#!/usr/bin/env bash
# Optional end-to-end check with the chart's Ollama model. No host files or ports.
set -euo pipefail
name="py-voice-$$"
image=poweryou-mcp:local-test
cleanup() {
  docker rm -fv "$name-mcp" "$name" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null
}
docker network create "$name" >/dev/null
trap cleanup EXIT
export MCP_TOKEN=$(openssl rand -hex 24)
export OLLAMA_MODEL=qwen3:4b
docker run -d --name "$name" --network "$name" --network-alias poweryou-ollama \
  --user 1000:1000 --cap-drop ALL --cpus=4 --memory=10g -e HOME=/tmp -e OLLAMA_HOST=0.0.0.0:11434 \
  -e OLLAMA_NO_CLOUD=1 -e MODEL="$OLLAMA_MODEL" ollama/ollama:0.18.3 >/dev/null
helm template poweryou deploy/poweryou | node --input-type=module -e '
  import {parseAllDocuments} from "yaml";
  import {readFileSync} from "node:fs";
  const docs = parseAllDocuments(readFileSync(0,"utf8")).map(doc=>doc.toJS());
  process.stdout.write(docs.find(d=>d.kind==="Deployment" && d.metadata.name==="poweryou-ollama").spec.template.spec.containers[0].lifecycle.postStart.exec.command[2]);
' | docker exec -i "$name" /bin/sh -e 2>&1 | tr '\r' '\n' | tail -c 400
docker run -d --name "$name-mcp" --network "$name" -e MCP_TOKEN -e POWERYOU_ROOT=/tmp \
  -e OLLAMA_URL=http://poweryou-ollama:11434 -e OLLAMA_MODEL "$image" >/dev/null
sleep 2
docker exec "$name-mcp" node --input-type=module -e '
  import {writeFileSync} from "node:fs";
  const date=new Date().toLocaleDateString("sv-SE");
  const tasks=[{id:"internal-id",start:date,title:"Køb kaffe",repeat:"once",completed:[],time:""}];
  writeFileSync("/tmp/Huskeliste.md","---\npower-you-tasks: "+JSON.stringify({version:1,tasks})+"\n---\n");
  const r=await fetch("http://127.0.0.1:3000/briefing",{method:"POST",headers:{Authorization:"Bearer "+process.env.MCP_TOKEN}});
  const body=await r.text();
  console.log(body);
  if(!r.ok || !/^Godmorgen/i.test(body) || !/køb kaffe/i.test(body) || body.includes("internal-id") || !body.endsWith("Hvad er du taknemmelig for i dag?"))process.exit(1);
'
