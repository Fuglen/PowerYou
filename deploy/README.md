# pip på Kubernetes

Helm-chartet i [pip](pip) kan læses direkte af Argo CD. Brug ét chart pr. namespace. [argocd.yaml](argocd.yaml) peger på `master` i [Fuglen/pip](https://github.com/Fuglen/pip) og på namespace `fuglen` i det cluster, hvor Argo kører. Tilpas repo, revision, projekt og destination før brug.

**Tidligere installationer.** Chartet bruger nye navne til tjenester, diske, Secret og databasebruger. Det overtager ingen eksisterende diske eller databaser automatisk. Tag backup af de tre diske, og afprøv gendannelse separat, før du skifter en eksisterende installation. Sæt `mcp.folder` til samme rodmappe som i Obsidian, fx `PowerYou`, hvis du stadig bruger den mappe.

## Hvad der kører

| Tjeneste i namespace fuglen | Funktion | Lager |
|---|---|---|
| `pip-mcp:3000` | Streamable HTTP på `/mcp`, dansk morgenoverblik på `/briefing`, status på `/healthz` | 5 GiB til noter og LiveSync |
| `pip-ollama:11434` | Ollama på CPU med Qwen3 4B. Henter modellen fra Ollamas register ved første start | 10 GiB |
| `pip-couchdb:5984` | Enkeltstående CouchDB til en separat Self-hosted LiveSync-database | 10 GiB |

LiveSync CLI kører som ekstra container i MCP-podden. De deler én disk. LiveSync oversætter mellem CouchDB og filer, mens MCP kun monterer mappen `pip`. Kun initialiseringen og CouchDB får administratoradgang. MCP har ingen databasekodeord og anvender kun kendte notestier. Obsidian-pluginet har fortsat ingen afhængighed af serveren.

Alle tre tjenester bruger ClusterIP. Uden ekstra Helm-værdier er de kun tilgængelige internt. Argo CD indlæser [values-fuglen.yaml](pip/values-fuglen.yaml) og giver Traefik adgang til CouchDB og MCP. Ollama forbliver intern. Chartet opretter ingen DNS-poster eller ekstern load balancer.

Chartet kræver en CNI, der håndhæver NetworkPolicy. Hold namespace og podlabels under adgangskontrol. Traefik afslutter TLS. Kald i clusteret bruger HTTP. Brug et betroet privat net eller mTLS ved følsomme data.

## HTTPS på fuglen.tv

| Adresse | Brug | Godkendelse |
|---|---|---|
| `https://sync.fuglen.tv` | Serveradresse i Self-hosted LiveSync. Angiv databasen separat, som standard `pip-test` | Brugeren `pip` og `sync-password` |
| `https://mcp.fuglen.tv/mcp` | Streamable HTTP | `Authorization: Bearer <mcp-token>` |

På sync-værten tillader Ingress kun `/`, `/_session` og den valgte database med understier. CouchDBs administrationsside og serverkonfiguration er interne. På MCP-værten er kun `/mcp` offentlig. Brug fortsat en intern forbindelse til `/briefing` og `/healthz`.

1. Kontrollér, at Traefiks pods i namespace `traefik` har de labels, der er angivet i `ingress.controller` i [values-fuglen.yaml](pip/values-fuglen.yaml). Kontrollér også, at [cert-manager](https://cert-manager.io/docs/usage/ingress/) viser `Ready=True` for `ClusterIssuer` med navnet `cloudflare-fuglen-clusterissuer`.

```bash
kubectl get ingressclass traefik
kubectl -n traefik get pods -l app.kubernetes.io/name=traefik --show-labels
kubectl -n traefik get svc
kubectl get clusterissuer cloudflare-fuglen-clusterissuer
```

2. Opret posterne `sync` og `mcp` i Cloudflare for `fuglen.tv` med **DNS only**. Brug Traefiks offentlige IPv4-adresse til A-poster eller dens offentlige værtsnavn til CNAME. Tilføj kun AAAA, hvis Traefik også er tilgængelig via IPv6.
3. Sørg for, at den gren, Argo læser, indeholder chartet og værdifilen. Opdatér også selve Argo-applikationen med [argocd.yaml](argocd.yaml), hvis den allerede findes. Den skal indlæse `values-fuglen.yaml`. Følg trinnene nedenfor ved første installation.
4. Vent på de to certifikater, og kontrollér HTTPS uden at sende adgangskoder. Begge kald skal give HTTP 401. Test derefter fra LiveSync og MCP-klienten.

```bash
kubectl -n fuglen get ingress pip
kubectl -n fuglen get certificate pip-sync-tls pip-mcp-tls
curl -sS -o /dev/null -w '%{http_code}\n' https://sync.fuglen.tv/pip-test
curl -sS -o /dev/null -w '%{http_code}\n' -X POST https://mcp.fuglen.tv/mcp
```

## Første installation med testdata

1. Læg ændringerne på den gren, Argo læser. [GitHub Actions](../.github/workflows/mcp.yml) tester containerne og publicerer efter en vellykket kørsel på `master` til `ghcr.io/fuglen/pip-mcp` med både commit-SHA og `master`. Første gang skal imaget være tilgængeligt, før podden kan starte. Giv namespace adgang via en imagePullSecret på standard-servicekontoen, hvis pakken er privat. Husk at give Argo læseadgang til et privat repo.
2. Vælg StorageClass med vedvarende diske og en node med plads i [values.yaml](pip/values.yaml). Standard er clusterets StorageClass og fri placering. Til AX102 kan du bruge `nodeSelector` med den faktiske værdi af `kubernetes.io/hostname`. Ressourcer er startværdier. Ollama har et loft på 4 CPU og 10 GiB, én parallel forespørgsel og én indlæst model. Test under realistisk belastning.
3. Opret et Secret med navnet `pip` i det valgte namespace. Spring oprettelsen af namespace over, hvis det allerede findes. Brug gerne jeres secret manager. Nedenstående Bash-eksempel opretter nye, tilfældige nøgler ved første installation. Gem dem i en sikker backup. Kør kun på det tilsigtede cluster.

```bash
kubectl config current-context
kubectl create namespace fuglen
kubectl -n fuglen create secret generic pip \
  --from-file=admin-password=<(openssl rand -hex 32 | tr -d '\n') \
  --from-file=sync-password=<(openssl rand -hex 32 | tr -d '\n') \
  --from-file=mcp-token=<(openssl rand -hex 32 | tr -d '\n')
```

4. Validér og opret Argo-applikationen. Alternativt kan jeres eksisterende Argo-opsætning pege direkte på `deploy/pip`. Chartet læser ingen hemmeligheder under rendering.

```bash
helm lint deploy/pip -f deploy/pip/values-fuglen.yaml
helm template pip deploy/pip --namespace fuglen -f deploy/pip/values-fuglen.yaml
kubectl apply -f deploy/argocd.yaml
kubectl -n fuglen get pods,pvc
```

5. Vent på modelhentning og tre klar-markerede deployments. Hvis CouchDB endnu ikke er klar, prøver Kubernetes automatisk init-containeren igen. Test på egen maskine via port-forward.

```bash
kubectl -n fuglen port-forward svc/pip-mcp 3000:3000
```

I en anden terminal kan du teste med en klient, der understøtter Streamable HTTP og en Bearer-header. Undgå at kopiere nøglen ind i chat eller Git.

```bash
export MCP_TOKEN="$(kubectl -n fuglen get secret pip -o jsonpath='{.data.mcp-token}' | base64 -d)"
curl -fsS http://127.0.0.1:3000/healthz
curl -fsS -X POST -H "Authorization: Bearer $MCP_TOKEN" http://127.0.0.1:3000/briefing
curl -fsS -H "Authorization: Bearer $MCP_TOKEN" -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' \
  http://127.0.0.1:3000/mcp
unset MCP_TOKEN
```

MCP er stateless og accepterer kun POST uden browser-Origin. Kun `GET /healthz` kan kaldes uden nøgle. Et kald til `POST /briefing` sender dagens fokus, åbne opgavers titler og tidspunkter samt dagens aftaler til den interne Ollama. Den får ingen værktøjer til at skrive, ingen fritekst fra journalen og ingen refleksionssvar. Kontrollér selv opsummeringen. Ved utilgængelig AI kan MCP stadig bruges.

## Forbind Obsidian

Chartet anvender de ni [CouchDB-indstillinger fra Reddit-guiden](https://www.reddit.com/r/selfhosted/comments/1eo7knj/guide_obsidian_with_free_selfhosted_instant_sync/) via [couch.ini](pip/couch.ini). CouchDB kører på én node med en ikke-partitioneret database. Kubernetes kontrollerer [`/_up`](https://docs.couchdb.org/en/stable/api/server/common.html#up) med godkendelse inde i containeren. Du behøver ikke konfigurere serveren manuelt i Fauxton.

Guiden bruger serverens administratorkonto i Obsidian. Her håndterer Kubernetes oprettelsen af databasen, så Obsidian og CLI'en kan bruge `pip`. Brug kun `sync-password` på enhederne. LiveSync-funktioner til serverkonfiguration og genopbygning af hele fjernserverens database kræver yderligere rettigheder.

Bootstrap opretter `pip-test`, og LiveSync i MCP-podden bruger allerede databasen. Selv den første Obsidian-enhed skal derfor tilsluttes som **ekstra enhed**. I [LiveSync 1.0.59](https://github.com/vrtmrz/obsidian-livesync/blob/1.0.59/src/modules/features/SetupManager.ts#L545-L555) planlægger valget af første enhed en genopbygning af serverens database.

1. Brug en ny test-vault med mappen `pip` og uden anden synkronisering. Vælg **I am adding a device to an existing synchronisation setup** → **Configure a remote manually** i Self-hosted LiveSync.
2. Vælg samme kryptering som i CLI'en. Denne testopsætning har **End-to-End Encryption** slået fra. Vælg **CouchDB**.
3. Angiv `https://sync.fuglen.tv` i **URL**, `pip-test` i **Database Name**, `pip` i **Username** og værdien af `sync-password` i **Password**. Databasenavnet skal kun stå i sit eget felt.
4. Vælg **Connect to existing database and continue**. Hvis du bliver spurgt om retningen, vælg **Join this device**. Følg vejledningen om genstart og **Fetch**. Kontrollér filerne, før du aktiverer automatisk synkronisering i **Sync Settings**.

Til lokal test kan du bruge port-forward til `svc/pip-couchdb 5984:5984` og adressen `http://127.0.0.1:5984` på samme computer. Den synkroniserede kopi og CLI-tilstanden indeholder private data i klartekst. Slå lagringskryptering og backup til før brug af personlige noter.

Opret en testopgave i Obsidian og forespørg `get_tasks`. Verificér at begge klienter ser samme data. Først derefter kan du sætte `mcp.write: true` i Git. Det giver alle indehavere af MCP-nøglen adgang til de fire skriveværktøjer. Tjek i en separat testjournal, at en refleksion kommer tilbage i Obsidian. En kvittering bekræfter en lokal filændring. Synkronisering sker efterfølgende, og samtidige redigeringer fra andre klienter kan give konflikter. Kør én replika og behold Recreate.

**Eksisterende vault**. Tilslut aldrig standardopsætningen til en eksisterende krypteret eller gendannet database. Afprøv en backup i en separat installation. Tilpas [CLI-indstillingerne](https://github.com/vrtmrz/obsidian-livesync/blob/main/src/apps/cli/README.md) til samme kryptering, filnavne og synkroniseringsregler som klienten. En etableret database kan kræve en indledende hentning til tomt lager. Skift ikke database som en migrationsmetode. Mappen med noter og klientens arbejdsmappe er adskilt pr. databasenavn. En manglende eller forældet synkronisering kan give tomme eller forældede svar.

### Fejl 401 med `You are not a server admin`

Brugeren `pip` kan læse og skrive noter. [CouchDB kræver serveradministratorrettigheder](https://docs.couchdb.org/en/stable/api/database/security.html) for at oprette eller slette selve databasen. Behold `pip` i Obsidian. Kontrollér først læseadgangen fra din computer. Indtast værdien af `sync-password`, når curl spørger. Kommandoen viser kun HTTP-status.

```bash
curl -sS -u pip -o /dev/null -w 'HTTP %{http_code}\n' 'https://sync.fuglen.tv/pip-test/_changes?limit=1'
```

- **200** betyder, at brugeren kan læse ændringer. Kontrollér den aktive forbindelse i LiveSync. Annullér en eventuel planlagt **Rebuild**. Hvis testdataene i CouchDB er komplette, og du har sikret lokale ændringer, kan du vælge **Maintenance** → **Reset Synchronisation on This Device** → **Schedule and Restart**. Det genopbygger den lokale synkronisering fra serveren.
- **401 eller 403** på dette læsekald kræver kontrol af brugernavn, kodeord og medlemskab af `pip-test`. Bootstrap ændrer hverken eksisterende brugeres kodeord eller eksisterende databasers rettigheder.
- Se efter den afviste metode og sti i loggen for `pip-couchdb`. `PUT /pip-test/` forsøger at oprette databasen, og `DELETE /pip-test/` forsøger at slette den. En sti med et dokument-id efter databasenavnet er derimod et dokumentkald.

## Værktøjer og Home Assistant

| Værktøj | Argumenter |
|---|---|
| `get_daily_overview` | Valgfri `date` i formatet YYYY-MM-DD. Standard er i dag i Europe/Copenhagen |
| `get_tasks` | Åbne opgaver. Brug enten `date` eller `undated: true`, ellers alle projekter og næste åbne gentagelse |
| `create_task` | `title`, evt. `date` og `project` som farve-id. Uden dato lander den i indbakken |
| `complete_task` | `id` og den viste `date` ved planlagte opgaver |
| `add_reflection` | `section` med værdien `gratitude`, `wins` eller `improvements`, plus `text` og evt. `date` |
| `set_morning_mood` | `mood` fra 0 til 100 samt evt. `date`. Overskriver ikke et andet tal |

Til Home Assistant kan en REST-kommando kalde `/briefing` med en nøgle i HA's secrets. Den eksisterende [MCP-klient](https://www.home-assistant.io/integrations/mcp/) kræver en agent med værktøjsstøtte. Hvis klienten kun har OAuth, skal en privat proxy autentificere klienten og tilføje Bearer-headeren til MCP. Der er ingen OAuth-server i dette chart. Åbn kun for den specifikke proxy via `clients.mcp`, f.eks. følgende ekstra Helm-værdier. Giv kun adgang til Ollama eller CouchDB via egne regler og adgangskontrol efter behov.

```yaml
clients:
  mcp:
    - namespaceSelector:
        matchLabels:
          kubernetes.io/metadata.name: private-gateway
      podSelector:
        matchLabels:
          app: pip-proxy
```

## LiveSync stopper under opstart

Efter skiftet fra CLI 1.0.40 til 1.0.59 kan `daemon` stoppe ved `keyvalue-db.json`. Den gamle tilstand angiver ikke, hvilken database og vault den tilhører. Beskederne om `sls+` er normale. Se [LiveSync om ældre tilstand og gendannelse](https://github.com/vrtmrz/obsidian-livesync/blob/1.0.59/src/apps/cli/README.md#interrupted-reconstruction-and-older-runtime-state).

Hvis loggen viser `The remote database has been rebuilt or corrupted` efterfulgt af `Initial replication failed`, har LiveSync låst databasen for klienter, der endnu ikke er godkendt efter en genopbygning. Det kan også ske for en helt ny replika. Beskeden er ikke i sig selv tegn på beskadigede noter.

Til testinstallationen vælger [values-fuglen.yaml](pip/values-fuglen.yaml) `sync.replicaId: v3` og `sync.initialFetch: true`. Init-containeren `livesync-fetch` kører [`fetch --force`](https://github.com/vrtmrz/obsidian-livesync/blob/1.0.59/src/apps/cli/README.md#command-overview) én gang, inden MCP og den normale synkronisering starter. Den henter fra `pip-test` til de nye mapper `sync-pip-test.v3` og `vault-pip-test.v3` på disken `pip-mcp`. De oprindelige mapper og `.v2` bevares. Ændringer, der kun findes der, kommer ikke automatisk med. Låsen gælder stadig for andre nye klienter.

Efter en vellykket hentning gemmer init-containeren CLI'ens databasevalg i `/data/.pip-fetch.json`. Ved genstart genbruger den kopien. Hvis filen mangler, og der allerede er noter eller lokal databasetilstand, stopper den for at beskytte filerne. Det kan f.eks. ske efter en afbrudt hentning. Kontrollér da loggen og ret årsagen, før du vælger et nyt, ubrugt `sync.replicaId`.

Behold samme replikations-id ved genstart og almindelige opdateringer. Et nyt id kræver plads til en ekstra kopi. Før du skifter id på en installation med rigtige noter, skal du tage backup, sikre eventuelle lokale ændringer og kontrollere, at CouchDB har alle noter. Slet ikke PVC'en eller `keyvalue-db.json`, og kør ikke `rebuild --force` mod den delte database.

Når Argo CD har synkroniseret ændringen, skal `livesync-fetch` vise `Command 'fetch' completed` eller `Initial fetch already complete`. Se derefter efter `Initial replication complete` og `LiveSync active` i `livesync`. Kontrollér en kendt testopgave med `get_tasks`.

```bash
kubectl -n fuglen logs deployment/pip-mcp -c livesync-fetch --tail=40
kubectl -n fuglen rollout status deployment/pip-mcp
kubectl -n fuglen logs deployment/pip-mcp -c livesync --tail=40
```

## Opdatering og test

Fastlås `mcp.image` til den publicerede commit-SHA i Git ved opdatering. Argo registrerer ikke et nyt image bag et uændret `master`-tag. Bevar de tre PVC'er og sikkerhedskopiér dem separat. Sletning af namespace sletter også PVC'erne. Skift af `sync-password` kræver også en ændring af brugeren i CouchDB. Genstart berørte pods efter ændringer i Secret.

```bash
npm ci
node tests/ingress.mjs
npm run build:mcp
docker build -t pip-mcp:local-test -f packages/mcp-server/Dockerfile .
bash tests/containers.sh
# Valgfrit. Henter Ollama og modellen på flere GB og bruger kun testdata.
bash tests/briefing.sh
```

Til lokal kørsel uden Docker skal du sætte `PIP_ROOT` til rodmappen i en testkopi og `MCP_TOKEN` til mindst 32 tilfældige tegn. Kør `npm run build:mcp && npm run start:mcp`. Serveren bruger `POWERYOU_ROOT`, hvis `PIP_ROOT` mangler. Uden begge variabler er standardstien `/vault/pip`. Standardbinding er 127.0.0.1. `MCP_WRITE=true` aktiverer skrivning. `OLLAMA_URL` og `OLLAMA_MODEL` aktiverer briefing.
