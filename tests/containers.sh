#!/usr/bin/env bash
# Isolated smoke test, no host ports, real note data or cluster required.
set -euo pipefail
name="pip-smoke-$$"
image=pip-mcp:local-test
chart=deploy/pip
config=$(mktemp -d)
cleanup() {
  docker rm -fv "$name-mcp" "$name-sync" "$name-db" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null
  docker volume rm "$name" "$name-data" >/dev/null
  rm -f "$config"/{manifest,launch,fetch,ready,single.ini}
  rmdir "$config"
}
helm template pip "$chart" -f "$chart/values-fuglen.yaml" > "$config/manifest"
sync_image=$(node --input-type=module -e '
  import { parseAllDocuments } from "yaml";
  import {readFileSync, writeFileSync} from "node:fs";
  const docs = parseAllDocuments(readFileSync(process.argv[1],"utf8")).map(doc => doc.toJS());
  const couch = docs.find(d=>d.kind==="Deployment" && d.metadata.name==="pip-couchdb").spec.template.spec.containers[0];
  const ini = docs.find(d=>d.kind==="ConfigMap" && d.metadata.name==="pip-couchdb").data["single.ini"];
  writeFileSync(process.argv[2]+"/single.ini", ini, { mode: 0o644 });
  writeFileSync(process.argv[2]+"/ready", couch.readinessProbe.exec.command[2]);
  const pod = docs.find(d=>d.kind==="Deployment" && d.metadata.name==="pip-mcp").spec.template.spec;
  const sync = pod.containers.find(c=>c.name==="livesync");
  writeFileSync(process.argv[2]+"/launch", sync.args[0]);
  writeFileSync(process.argv[2]+"/fetch", pod.initContainers.find(c=>c.name==="livesync-fetch").args[0]);
  process.stdout.write(sync.image);
' "$config/manifest" "$config")
docker network create --internal "$name" >/dev/null
docker volume create "$name" >/dev/null
docker volume create "$name-data" >/dev/null
trap cleanup EXIT
export ADMIN_PASSWORD=$(openssl rand -hex 24)
export COUCHDB_PASSWORD=$ADMIN_PASSWORD
export SYNC_PASSWORD=$(openssl rand -hex 24)
export MCP_TOKEN=$(openssl rand -hex 24)
export DATABASE=pip-test FOLDER=pip
docker run -d --name "$name-db" --network "$name" --network-alias pip-couchdb \
  --user 5984:5984 --cap-drop ALL -e COUCHDB_USER=admin -e COUCHDB_PASSWORD \
  -v "$config/single.ini:/opt/couchdb/etc/local.d/single.ini:ro" couchdb:3.5.1 >/dev/null
docker run --network none --rm --user 0:0 -v "$name:/vault" -v "$name-data:/data" "$image" \
  node -e 'for (const path of ["/vault","/data"]) require("fs").chownSync(path,1000,1000)'
for attempt in {1..30}; do
  if docker exec "$name-db" /bin/sh -ec "$(cat "$config/ready")" 2>/dev/null; then break; fi
  if [[ $attempt == 30 ]]; then echo "CouchDB readiness check failed"; exit 1; fi
  sleep 1
done
bootstrap() {
  docker run --rm --network "$name" --cap-drop ALL -v "$name:/vault" -e ADMIN_PASSWORD -e SYNC_PASSWORD -e DATABASE -e FOLDER \
    -v "$PWD/$chart/bootstrap.mjs:/bootstrap.mjs:ro" "$image" node /bootstrap.mjs
}
bootstrap || { docker logs "$name-db" 2>&1 |tail -14; exit 1; }
bootstrap
docker run --rm --network "$name" --cap-drop ALL -e ADMIN_PASSWORD -e SYNC_PASSWORD -e DATABASE \
  -v "$PWD/tests/couchdb.mjs:/check.mjs:ro" "$image" node /check.mjs
sync_options=(--network "$name" --cap-drop ALL --user 1000:1000 -e SYNC_PASSWORD -e DATABASE
  -v "$PWD/$chart/livesync.mjs:/init/livesync.mjs:ro" --entrypoint /bin/sh)
# Model an Obsidian client that has rebuilt and locked this test database.
docker run --rm "${sync_options[@]}" -e LIVESYNC_DB_PATH=/tmp/db "$sync_image" -ec '
  mkdir /tmp/db /tmp/seed
  node /init/livesync.mjs
  cli() { livesync-cli --vault /tmp/seed --settings /tmp/settings.json "$@"; }
  echo "Before rebuild" | cli put pip/test.md
  cli sync
  cli lock-remote
'
sync_options+=(-v "$name:/vault" -v "$name-data:/data" -e LIVESYNC_DB_PATH=/data)
# Neither a local-only note nor a partial CLI database may be overwritten.
docker run --rm "${sync_options[@]}" "$sync_image" -ec '
  for file in /vault/pip/local.md /data/keyvalue-db.json; do
    echo "local only" > "$file"
    if node /init/livesync.mjs fetch >/tmp/guard.log 2>&1; then exit 1; fi
    grep -Fq "Refusing to fetch over existing files" /tmp/guard.log
    grep -Fq "local only" "$file"
    test ! -e /data/.pip-fetch.json
    rm "$file"
  done
  echo "Existing replica protected"
'
run_init() {
  docker run --rm "${sync_options[@]}" "$sync_image" -ec "$(cat "$config/fetch")"
}
run_init
run_init | grep -F 'Initial fetch already complete'
docker run --rm "${sync_options[@]}" "$sync_image" -ec '
  grep -F "Before rebuild" /vault/pip/test.md
  test -s /data/.pip-fetch.json
  ! grep -Fq "$SYNC_PASSWORD" /data/.pip-fetch.json
'
docker run -d --name "$name-sync" "${sync_options[@]}" "$sync_image" -ec "$(cat "$config/launch")" >/dev/null
docker run -d --name "$name-mcp" --network "$name" --cap-drop ALL -v "$name:/vault" -e MCP_WRITE=true -e MCP_TOKEN "$image" >/dev/null
sleep 5
docker exec "$name-mcp" node --input-type=module -e '
  import {Client} from "@modelcontextprotocol/sdk/client/index.js";
  import {StreamableHTTPClientTransport} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
  const c = new Client({name:"test",version:"1"});
  await c.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:3000/mcp"), {requestInit:{headers:{Authorization:"Bearer "+process.env.MCP_TOKEN}}}));
  const r = await c.callTool({name:"create_task",arguments:{title:"Testopgave"}});
  if(r.isError) throw Error("task write failed");
  await c.close();
' || { docker logs "$name-mcp" |tail; exit 1; }
for i in {1..10}; do
  [[ "$(docker inspect -f '{{.State.Running}}' "$name-sync")" == true ]] || break
  sleep 3
  if docker run --rm --network "$name" -e SYNC_PASSWORD -e DATABASE "$image" node --input-type=module -e '
    const r=await fetch("http://pip-couchdb:5984/"+process.env.DATABASE+"/_all_docs",{headers:{Authorization:"Basic "+Buffer.from("pip:"+process.env.SYNC_PASSWORD).toString("base64")}});
    if(!(await r.text()).toLowerCase().includes("huskeliste"))process.exit(1);
  '; then echo "MCP -> LiveSync -> CouchDB OK"; break; fi
done
# Independent client database, sharing only the throwaway test credentials.
docker exec "$name-sync" sh -ec '
  export LIVESYNC_DB_PATH=/tmp/second
  mkdir "$LIVESYNC_DB_PATH" /tmp/other
  cp /tmp/settings.json /tmp/second.json
  cli() { livesync-cli --vault /tmp/other --settings /tmp/second.json "$@"; }
  if cli sync >/tmp/first-sync.log 2>&1; then echo "Unexpected global unlock"; exit 1; fi
  grep -Fq "remote database is locked" /tmp/first-sync.log
  echo "Remote lock still active for other clients"
  cli fetch --force
  cli cat pip/Huskeliste.md | grep -q Testopgave
  printf "%s\n" "---" "power-tracking:" "  version: 1" "  days:" "    2026-12-28:" "      mood: 81" "---" | cli put "pip/2026/Power Tracking.md"
  cli sync
'
for i in {1..15}; do
  if docker exec "$name-mcp" node --input-type=module -e '
    import {Client} from "@modelcontextprotocol/sdk/client/index.js";
    import {StreamableHTTPClientTransport} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
    const c = new Client({name:"test",version:"1"});
    await c.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:3000/mcp"), {requestInit:{headers:{Authorization:"Bearer "+process.env.MCP_TOKEN}}}));
    const r = await c.callTool({name:"get_daily_overview",arguments:{date:"2026-12-28"}});
    await c.close();
    if(r.isError || JSON.parse(r.content[0].text).mood!==81) process.exit(1);
  '; then echo "CouchDB -> LiveSync -> MCP OK"; exit 0; fi
  sleep 2
done
docker logs "$name-sync" 2>&1 |tail -25
exit 1
