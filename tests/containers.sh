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
  docker volume rm "$name" >/dev/null
  rm -f "$config"/{manifest,launch}
  rmdir "$config"
}
helm template pip "$chart" -f "$chart/values-fuglen.yaml" > "$config/manifest"
sync_image=$(node --input-type=module -e '
  import { parseAllDocuments } from "yaml";
  import {readFileSync, writeFileSync} from "node:fs";
  const docs = parseAllDocuments(readFileSync(process.argv[1],"utf8")).map(doc => doc.toJS());
  const containers = docs.find(d=>d.kind==="Deployment" && d.metadata.name==="pip-mcp").spec.template.spec.containers;
  const sync = containers.find(c=>c.name==="livesync");
  writeFileSync(process.argv[2], sync.args[0]);
  process.stdout.write(sync.image);
' "$config/manifest" "$config/launch")
docker network create --internal "$name" >/dev/null
docker volume create "$name" >/dev/null
trap cleanup EXIT
export ADMIN_PASSWORD=$(openssl rand -hex 24)
export COUCHDB_PASSWORD=$ADMIN_PASSWORD
export SYNC_PASSWORD=$(openssl rand -hex 24)
export MCP_TOKEN=$(openssl rand -hex 24)
export DATABASE=pip-test FOLDER=pip
docker run -d --name "$name-db" --network "$name" --network-alias pip-couchdb \
  --user 5984:5984 --cap-drop ALL -e COUCHDB_USER=admin -e COUCHDB_PASSWORD \
  -v "$PWD/$chart/couch.ini:/opt/couchdb/etc/local.d/single.ini:ro" couchdb:3.5.1 >/dev/null
docker run --network none --rm --user 0:0 -v "$name:/vault" "$image" node -e 'require("fs").chownSync("/vault",1000,1000)'
sleep 5
bootstrap() {
  docker run --rm --network "$name" --cap-drop ALL -v "$name:/vault" -e ADMIN_PASSWORD -e SYNC_PASSWORD -e DATABASE -e FOLDER \
    -v "$PWD/$chart/bootstrap.mjs:/bootstrap.mjs:ro" "$image" node /bootstrap.mjs
}
bootstrap || { docker logs "$name-db" 2>&1 |tail -14; exit 1; }
bootstrap
docker run -d --name "$name-sync" --network "$name" --cap-drop ALL --user 1000:1000 \
  -v "$name:/vault" -e LIVESYNC_DB_PATH=/tmp/db -e SYNC_PASSWORD -e DATABASE --entrypoint /bin/sh \
  "$sync_image" -ec "mkdir -p /tmp/db; $(cat "$config/launch")" >/dev/null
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
  mkdir "$LIVESYNC_DB_PATH"
  cli() { livesync-cli --settings /tmp/settings.json "$@"; }
  cli sync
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
