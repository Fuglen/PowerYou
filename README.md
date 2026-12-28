# pip

**pip** står for **Power in Planning**. Skriv dagbog i **PowerJournal**, planlæg dine dage i **PowerMap**, og følg dine vaner i **PowerTracking**. Alle tre bruger lokale Markdown-noter i Obsidian.

## Kode og serverdrift

`packages/core` indeholder fælles regler for datoer, refleksioner, opgaver, kalender og tracking. `packages/obsidian-plugin` indeholder Obsidian-visninger og filadgang med `src/main.ts` som indgang. `packages/mcp-server` er den valgfrie Node-server. Se [installation med Argo CD, Ollama og CouchDB](deploy/README.md). Pluginet kan fortsat bruges offline uden server.

## Kom i gang

1. Genindlæs Obsidian, og aktivér **pip** under **Indstillinger → Fællesskabsplugins**.
2. Vælg journalikonet, eller kør **pip: Åbn PowerJournal for i dag**.
3. Skriv i journalen med Obsidian-editoren. Vælg **Dagens overblik** i noten for at åbne kalenderen på journalens dato.

Hver dato har sin egen fil efter formatet `YYYY/MMMM/DD. MMMM - dddd`. Måneds- og ugedagsnavne er altid danske, også hvis enhedens sprog er engelsk:

```text
pip/
├── Huskeliste.md
└── 2026/
    ├── Power Tracking.md
    ├── november/
    │   ├── Power Map.md
    │   ├── 01. november - søndag.md
    │   └── 02. november - mandag.md
    └── december/
        ├── Power Map.md
        └── 01. december - tirsdag.md
```

Mapper og noter oprettes først, når du vælger at åbne en dato. PowerJournal og PowerMap deler rodmappe. Du kan vælge den under **Indstillinger → pip → Rodmappe til pip**. Der er ingen ekstra Journal-mappe i den nye struktur.

## Åbn fra filoversigten

- Vælg **Power Map.md** i en månedsmappe for at se den måned. Vælg filen i en årsmappe for at se hele året.
- Vælg **Power Tracking.md** i årsmappen for at se årets registreringer.
- Vælg **Huskeliste.md** i rodmappen for at se [alle opgaver på tværs af projekter](#huskeliste).
- Højreklik på en af datafilerne, og vælg **Åbn datafil som tekst**, hvis du vil se egenskaber og Markdown i en separat fane.

pip genkender datafilerne på både placeringen under journalmappen og den tilhørende egenskab. Andre noter med samme navn åbnes som normalt.

## PowerJournal

I **Dagens overblik** kan du skifte mellem **Tidslinje**, **Huskeliste**, **Tracking** og **Refleksion**. Vælg overskriften for at åbne PowerMap på journalens dato. Skriv frit i noten under overblikket.

Når du åbner journalen i direkte forhåndsvisning, flytter pip markøren ned under oversigten, hvis den lander i kodeblokken. En markør i din egen tekst bliver stående. I ren kildevisning, eller hvis der mangler en linje efter blokken, kan pip åbne læsevisning for at vise oversigten.

**Dagens overblik** viser **Dagens vigtigste** og aftalerne fra PowerMap. En lodret tidslinje viser døgnets timer i venstre side og farvede aftaleblokke placeret efter deres starttid. Blokkenes højde følger varigheden fra start- til sluttid, og samtidige aftaler står ved siden af hinanden. På dagens dato viser en rød linje det aktuelle tidspunkt og opdateres hvert minut. Tidslinjen kan rulles og starter omkring nu eller ved den første aftale på andre datoer. Opgaver med et tidspunkt kan krydses af på tidslinjen. Opgaver uden tidspunkt vises kun i **Huskeliste**.

Vælg **Opret → Aftale** for at tilføje en aftale. Vælg titlen på en aftale for at redigere den. Ret **Dagens vigtigste** direkte på tidslinjen eller i PowerMaps dagsvindue. Vælg cirklen i feltet for at ændre farven. Tryk Enter eller vælg **Gem**. Escape lukker farvevalget eller fortryder en ugemt ændring. Brug **Fra** og **Til** til start- og sluttid på samme dag. Tiderne vælges i kvarterer. **Til** viser kun senere tider og angiver varigheden ved hvert valg, fx **11:30 (1 t.)** ved start kl. 10:30. Ældre aftaler uden sluttid vises med en foreløbig højde på 30 minutter (afkortet ved midnat) og teksten **uden sluttid**; deres data ændres ikke automatisk. Hver aftale kan have sin egen farve fra PowerMaps farvevalg. Farvens navn kan læses i blokkens hjælpetekst, og ændringer af farven eller navnet slår igennem på tidligere aftaler. Dagens farve og de enkelte aftalers farver vælges uafhængigt.

Oversigten læser de samme lokale kalenderdata som PowerMap og opdateres efter ændringer; aftalerne kopieres ikke ind i journalteksten. Den vises i læsevisning og direkte forhåndsvisning. I kildevisning ses en `pip-day`-kodeblok med journalens dato. Nye journaler får blokken automatisk; eksisterende journaler får den, næste gang datoen åbnes gennem pip. Egne noter, egenskaber og opgaver bevares. Et forkert kalenderformat vises som en fejl i oversigten.

### Refleksion

Første gang du åbner dagens journal, starter den på **Refleksion**, hvis du endnu ikke har skrevet noget under **I dag er jeg taknemmelig for**. Vælg **Senere** for at gå direkte til tidslinjen. Fra Obsidian 1.8.7 huskes datoen på enheden. På ældre versioner gælder det, mens pluginet er indlæst.

- Skriv op til tre linjer i hver af grupperne **I dag er jeg taknemmelig for**, **Sejre** og **Forbedringer**. Alle tre er åbne hele dagen.
- Tryk Enter eller vælg fluebenet for at gemme en linje. **Refleksion** bliver åben, så du kan fortsætte. Vælg **Færdig** eller en anden fane, når du vil videre. Prikkerne viser, hvor mange du har skrevet. Det lille flueben animeres ved gemning, medmindre enheden har reduceret bevægelse slået til.
- Vælg en gemt linje for at rette den. Ryd feltet, og vælg papirkurven for at fjerne den. Tryk Escape for at fortryde. Gem dine kladder, før du lukker noten.
- På dagens tidslinje og huskeliste viser hjertet én af dine taknemmeligheder ad gangen. Den skifter hver anden time, mens pip er indlæst. Vælg hjertet for at åbne **Refleksion**.

Svarene gemmes lokalt som tekst i dagens `pip-day`-blok. Når du åbner en ældre journal gennem pip, flyttes genkendelige svar fra den tidligere standardskabelon ind i blokken. En uændret opgaveskabelon med **Mad til i morgen?** fjernes. Egne opgaver og afkrydsninger bliver i noten. Nye opgaver oprettes i **Huskeliste**.

### Dagens citat

Slå **Indstillinger → pip → Dagens citat** til for at se et engelsk citat med forfatter og kilde under overskriften i dagens journal. Feltet er skjult på andre datoer og ved fejl. Citatet skrives ikke i journalen.

Funktionen er slået fra som standard. Når du åbner dagens journal med funktionen slået til, henter pip et citat fra [ZenQuotes](https://zenquotes.io/) via `https://zenquotes.io/api/today`. Tjenesten kan se din IP-adresse og tidspunktet for kaldet. pip sender ingen noter, filnavne eller journaldatoer. Dagens citat genbruges på tværs af faner og gemmes også lokalt på enheden fra Obsidian 1.8.7. På ældre versioner gælder det kun, så længe pluginet er indlæst.

### Genveje med højreklik

| Højreklik på | Handlinger |
| --- | --- |
| En dato i PowerMap | Åbn journalen eller huskelisten, eller opret en aftale eller opgave. I årsvisningen kan du også redigere dagen uden at farvelægge den. |
| Et ledigt sted på tidslinjen | Opret en aftale eller opgave med det valgte kvarter som starttid. |
| En aftale eller opgave | Redigér, lav en kopi, eller slet med bekræftelse. Kopien gentages ikke og har ingen afkrydsninger. |

En kopi er en kladde, indtil du vælger **Gem**. Links og tekstfelter beholder deres almindelige menuer.

## PowerTracking

Vælg **Tracking** i journalen eller i dagsvinduet i PowerMap. Genvejen **Åbn PowerTracking** og diagramikonet åbner i dag i en separat fane. Registreringerne gemmes løbende. Tryk på et valgt svar igen for at rydde det. Et tomt felt tæller hverken som nej eller nul.

- Gem begge søvntider på den dato, hvor du stod op. Fra 23.30 til 07.00 giver 7 t. 30 min., også over nytår. Vælg **Nu** ved **Stod op**, når du står ud af sengen. Søvnlængden er hele tidsrummet inklusive eventuelle opvågninger.
- Angiv morgenform og arbejdsindsats i procent med skyderen eller talfeltet. Vælg ja eller nej for PowerMap, læsning, træning og planlægning af næste dag.
- Vælg **1** for kost som planlagt, **2** for små afvigelser eller **3** for en dag uden for planen. Skriv meditation i hele minutter eller som `mm:ss`, fx `10:30`. Brug **Noter** til fritekst.

Skift mellem **Dag**, **Måned** og **År**. Tryk på en måned og derefter en dato for at rette et svar. Vælg **Udvid** for at bruge hele vinduets bredde. Tabellen tilpasser sig bredden, skriftstørrelsen og antallet af synlige felter. I smalle vinduer står de udfyldte værdier under hver dato. Fold **Måneden i tal** eller **Året i tal** ud for at se alle nøgletal samlet. Vaner viser antal ja ud af antal svar. Kost viser summen, tekstfelter antallet af dage med tekst og søvnstart medianen omkring midnat. De øvrige tal viser gennemsnit af de udfyldte dage.

Vælg **Tilpas felter** for at omdøbe, flytte og skjule felter eller tilføje dine egne. Datoen er fast. Skjul det gamle felt og opret et nyt, hvis du vil skifte datatype. Historikken bevares. **Indstillinger → pip → Registrér besøg i PowerMap** kan automatisk sætte **Set PowerMap** til ja på dagens dato, hvis feltet er tomt. Funktionen er slået fra som standard.

Registreringerne gemmes lokalt i egenskaben `power-tracking` i én note pr. år, fx `pip/2026/Power Tracking.md`. Filen oprettes ved første gemning. Husk, at søvntider og andre personlige oplysninger følger med, hvis du synkroniserer eller deler mappen.

### Hent søvn fra Android via Home Assistant

Forbindelsen er valgfri og slået fra som standard. Manuel registrering virker offline. [Sleep Cycle inkluderer Health Connect i gratisudgaven på Android](https://support.sleepcycle.com/hc/en-us/articles/206704909-Sleep-Cycle-Freemium-vs-Premium-Features). Prøv først med én nat.

1. Giv Sleep Cycle tilladelse til at skrive søvn til Health Connect på Android. Kontrollér næste morgen, at Health Connect viser nattens registrering fra Sleep Cycle.
2. Giv Home Assistant Companion adgang til at læse søvn. Under **Indstillinger → Companion-app → Administrer sensorer** aktiverer du [Health Connect-sensorerne](https://companion.home-assistant.io/docs/core/sensors/) for søvnstart og søvnslut. Aktivér også søvnvarighed, hvis du vil bruge søvnfaser.
3. Find de fulde sensor-id’er i **Udviklerværktøjer → Tilstande** i Home Assistant. Kontrollér start og slut. Se efter `stageTypes`, `stageStartTimes` og `stageEndTimes` på varighedssensoren. [Søvnfaser er valgfrie i Health Connect](https://developer.android.com/health-and-fitness/health-connect/features/sleep-sessions).
4. Brug en separat Home Assistant-bruger uden administratorrettigheder. Opret et [langtidstoken under profilens sikkerhedsindstillinger](https://contributors.home-assistant.io/core/internals/auth-api/). Tokenet har brugerens rettigheder og kan give adgang til mere end søvn. Hold det privat.
5. På den enhed, der skal hente data, vælger du **Indstillinger → pip → Søvn fra Home Assistant → Forbindelse** i Obsidian 1.11.4 eller nyere. Indtast serverens HTTPS-adresse uden sti, tokenet og sensor-id’erne. Vælg **Test og aktivér**. En lokal server med et betroet certifikat er nok. Telefonen skal kunne sende til serveren, og enheden med Obsidian skal kunne nå den ved import. Begynd gerne med én enhed, hvis boksen synkroniseres.

Åbn dagens journal eller dagsvisningen for i dag. pip henter kun den seneste registrering, hvis den slutter i dag i enhedens tidszone og varer 3–18 timer. Der køres ingen baggrundstjeneste. Automatiske forsøg genbruges i ti minutter. Hvis forbindelsen eller registreringen mangler, kan du prøve **Hent søvn** igen senere samme dag. Knappen udfylder kun tomme tider. Har du allerede trykket **Nu**, kan du dermed hente søvnstart uden at ændre, hvornår du stod op.

pip bruger første søvnfase og første registrerede tidspunkt ude af sengen efter sidste søvnfase, når de findes. Ellers bruger den registreringens start eller slut. Tjek kilden over felterne, og ret tiderne efter behov. En afsluttet registrering kan fx betyde, at du slukkede alarmen, mens du stadig lå i sengen.

Ved test og import sender pip tokenet og de valgte sensor-id’er til din egen [Home Assistant-server](https://developers.home-assistant.io/docs/api/rest/). Ingen noter sendes. Forbindelsen gemmes i Obsidians lager til hemmeligheder. Kun tider, varighed og kildetype gemmes i årsnoten. Vælg **Afbryd** for at fjerne forbindelsen og tilbagekald tokenet i Home Assistant. Tidligere registreringer bevares.

## Huskeliste

Åbn **Huskeliste.md** i rodmappen, vælg listeikonet i båndet, eller kør **pip: Åbn huskelisten**. Ikonet og kommandoen virker også før den første opgave er gemt. Bruger du dem fra en journal, åbnes listen på journalens dato. Du kan også vælge **Åbn hele huskelisten** under journalens opgaver.

### På tværs af projekter

**Alle opgaver** viser som udgangspunkt åbne opgaver fra `Huskeliste.md`, grupperet efter projekt. Du ser både opgaver uden dato og planlagte opgaver, også fra tidligere år. For hver gentagelse vises kun den næste åbne forekomst fra og med i dag. Vælg et projekt for at afgrænse listen, eller søg efter titel, projekt, lokation eller issue-link.

- Skriv i **Ny opgave uden dato** under **Alle opgaver** eller **Uden dato**. Vælg eventuelt et projekt, og tryk på Enter. Du kan også bruge kommandoen **pip: Tilføj opgave uden dato** fra enhver note.
- Vælg **Uden dato** for at se de opgaver, du endnu ikke har planlagt. Du kan krydse dem af med det samme eller vælge **Vælg dato**, når du ved, hvornår de skal laves. På en bred skærm kan du også trække dem til en ugedag øverst.
- Vil du fjerne datoen igen, så vælg enkeltopgavens titel, markér **Uden dato**, og vælg **Gem**. Projekt, links og flueben følger med. Tidspunkt og gentagelse kræver en dato.
- Vælg **Udførte** for at se afsluttede enkeltopgaver. Du finder tidligere afkrydsninger af gentagelser og ældre opgaver fra kalendernoter i dags- og ugevisningen.

Se eksempler på [alle opgaver](docs/huskeliste-alle.png), [opgaver uden dato](docs/huskeliste-uden-dato.png) og [listen på mobil](docs/huskeliste-mobil.png).

### Dag og uge

- Vælg en dag i ugen, brug pilene til at skifte uge, eller spring til en dato i datofeltet. **I dag** viser dagens liste. Tallene viser åbne opgaver.
- Vælg **Hele ugen** for at se opgaverne fra mandag til søndag. Vælg en datooverskrift for at se dagen alene.
- **Tidligere** og **Kommende** viser åbne enkeltopgaver i `Huskeliste.md` med en dato før og efter den valgte dag. På smalle skærme hedder de **Før** og **Efter**. Vælg **Dag** eller **Uge** for at vise ugekalenderen.
- Skriv i **Ny opgave** i dags- eller ugevisningen, og tryk på Enter for at føje en enkeltopgave til den valgte dag. Har du valgt et projekt, får opgaven dets farve. Vælg **Opret** for at angive tidspunkt, gentagelse eller lokation.
- Træk en opgave til en dag øverst, eller vælg **… → Flyt til dato…**. Ved gentagelser flyttes kun den valgte forekomst.

Se eksempler på [en dag](docs/huskeliste-dag.png) og [en uge](docs/huskeliste-uge.png).

### I journalen og PowerMap

Vælg **Huskeliste** i journalen eller på en dag i PowerMap. Tallet viser, hvor mange opgaver der mangler den dag. De udførte opgaver står nederst. Journalens almindelige Markdown-afkrydsninger under **Opgaver** er stadig dine egne og synkroniseres ikke med huskelisten.

1. Vælg **Opret → Opgave**, og skriv en titel. Opgavetypen er allerede valgt, når du starter i huskelisten.
2. Vælg dato og eventuelt et tidspunkt. Som udgangspunkt optræder opgaven én gang.
3. Vælg eventuelt en **Gentagelse**, og vælg **Gem**.

### Gentagelser for opgaver og aftaler

Vælg dagligt, ugentligt, alle hverdage, månedligt på en dato eller ugedag, eller årligt. Med **Tilpasset…** kan du fx vælge hver tredje uge på tirsdage, fredage og søndage. Ugen starter mandag. Under **Slutter** kan du vælge **Aldrig**, en slutdato eller et antal forekomster. En oversprunget forekomst tæller med. Redigering gælder hele serien. Vælg **Slet → Kun denne dag** for at fjerne en enkelt forekomst.

Vælger du en femte ugedag i måneden, gentages den på den sidste af den ugedag i hver måned. Årlige gentagelser den 29. februar vises kun i skudår.

Ugentlige opgaver følger startdatoens ugedag. Månedlige opgaver følger datoen og bruger sidste dag i kortere måneder. En opgave fra 31. januar falder fx den 28. eller 29. februar og derefter den 31. marts. Slutdatoen er med i serien.

Afkrydsning og fjernelse af et flueben gælder kun den viste dag. Vælg opgavens titel for at redigere hele serien. Vælg **Slet → Kun denne dag** for at springe en enkelt forekomst over. **Slet hele serien** fjerner også tidligere afkrydsninger. Hvis du vil bevare historikken, kan du sætte en slutdato i stedet.

Ældre aftaler uden starttid kan krydses af i huskelisten. De ligger fortsat i månedens kalendernote. Giver du dem en starttid, vises de igen som aftaler på tidslinjen.

Aftaleserier, opgaver, afkrydsninger og undtagelser gemmes lokalt i egenskaben `pip-tasks` i `pip/Huskeliste.md`. Filen oprettes først, når du gemmer en opgave eller aftaleserie. En gentagelse kræver kun én post, også når den går på tværs af år. pip opretter ingen fremtidige journaler og sender ingen påmindelser.

### Lokation og mødelink

Brug **Lokation eller mødelink** på en aftale eller opgave. En adresse eller et sted giver **Vis rute** i Google Maps. Et mødelink, der starter med `https://`, giver **Åbn møde**. Du kan også indsætte et delt Google Maps-link. Kontrollér adressen eller domænet, før du åbner linket.

Oplysningerne ligger i noten og kan derfor være synlige for andre med adgang til boksen. pip slår ikke adresser op og henter ikke din position. Først når du åbner linket, sendes destinationen til Google Maps eller linket til den valgte mødetjeneste via enhedens browser eller app. Navigation afhænger af enheden og dens lokationstilladelser. Der er ingen kontotilknytning eller Google Meet-integration.

## PowerMap

Åbn **pip: Åbn PowerMap** fra kommandopaletten eller kalenderikonet. Kalenderen viser en måned fra mandag til søndag. Brug pilene, månedsvælgeren eller **I dag** til at navigere.

Vælg **År** for at se hele året som 12 små månedskalendere i et 4 × 3-dashboard. Hver måned går fra mandag til søndag som en almindelig kalender. Årsoversigten viser datoer og projektfarver uden dagstitler eller aftaler. Kalenderen tilpasser højden til panelet, så alle årets dage er synlige uden at rulle. ISO-ugenummeret står i venstre side af hver uge i begge visninger. **Måned** skifter tilbage til dagene med detaljer.

I siden har hver projektfarve plads til en **Årlig vision**. Skriv visionen, og vælg **Gem** ved projektet. Visioner gemmes separat for hvert år og følger farvens faste id, også når projektet omdøbes. Kladder bevares, mens du farvelægger eller skifter mellem år i den åbne kalenderfane; gem dem før fanen lukkes. Ved mange projekter kan visionskolonnen rulles uafhængigt af kalenderen.

Vælg et projekts farveknap i siden, og vælg derefter dagene for at farvelægge dem. **Fjern farve** vælger et viskelæder. Du kan også bruge **Markér flere dage** og **Farvelæg markering** hen over flere måneder. Almindelige klik i årsvisningen ændrer kun farven og bevarer titler og aftaler.

Vælg en dag for at redigere:

- Skriv direkte i **Dagens vigtigste**, og vælg cirklen for at ændre farve. Tryk Enter eller vælg **Gem**.
- **Aftaler** viser dagens aftaler i tidsrækkefølge. Vælg **Opret** for at tilføje en aftale eller opgave. Vælg **Tilføj tidspunkt**, hvis du kender tiden. Aftaler uden tid står i kalenderen og over journalens tidslinje. Vælg aftalens titel for at tilføje tiden senere. Når du opretter fra journalen, er tidsfelterne synlige med det samme.
- **Huskeliste** viser opgaverne for den valgte dag. I månedskalenderen står antallet af åbne opgaver ved datoen.
- **Åbn journal** gemmer ændringer i dagens hovedtitel og farve og åbner dagens journal i en ny fane. Journalen bruger fortsat dit danske filnavneformat.

På smalle skærme viser dagene hovedtitlen og antal aftaler. Vælg dagen for at se og redigere alle detaljer. Farveforklaringen flytter under kalenderen, når der er mindre plads.

**Farveforklaring** viser, hvad dine farver betyder. Vælg **Tilpas farver** i kalenderen eller under **Indstillinger → pip** for at ændre navne, vælge præcise farver og tilføje dine egne kategorier. Farverne har faste id’er, så en ændring af navn eller farve også vises på tidligere dage uden at omskrive kalendernoterne.

**Skjul** fjerner en farve fra nye valg. Gamle markeringer bevares, og farven vises stadig i forklaringen i de måneder, hvor den bruges. Du kan vælge **Vis** for at tage den i brug igen. Teksten i dagsoverskriften tilpasses automatisk, så den kan læses på både lyse og mørke farver. Farveindstillingerne gemmes gennem Obsidian sammen med pluginets øvrige indstillinger.

### Markér og kopiér dage

- **Ctrl+klik** tilføjer eller fjerner en dag. Brug **Cmd** i stedet for Ctrl på Mac.
- **Shift+klik** markerer hele perioden fra det seneste klik. Hvis slutdagen allerede er markeret, fjernes markeringen for hele perioden.
- Vælg **Markér flere dage** for at markere med tryk eller ved at trække hen over dagene. Brug **Redigér markering** til en fælles titel eller farve.
- Tryk **Ctrl+C** eller vælg **Kopiér**. Vælg en ny startdag, eventuelt i en anden måned, og tryk **Ctrl+V** eller vælg **Indsæt**. **Escape** rydder markeringen og kopien i kalenderfanen. Systemets udklipsholder ændres ikke.

Flere kopierede dage beholder deres indbyrdes afstand, når du vælger én startdag. Du kan også kopiere én dag til flere markerede dage eller vælge lige mange dage i begge markeringer. I det sidste tilfælde parres dagene i datorækkefølge. Eksisterende titler og farver på måldagene bevares. Opgaver og aftaler tilføjes som selvstændige poster uden gentagelser eller flueben. Journalteksten kopieres ikke.

Markeringen kan fortsætte i næste måned, og du kan ændre op til 366 dage ad gangen. Kun de felter, du ændrer, gemmes; de enkelte dages aftaler bevares. **Ingen farve** fjerner en tidligere farve. **Ryd hovedtitler** fjerner titlerne, når ændringen gemmes. **Ophæv markering** fjerner selve markeringen uden at ændre kalenderdata.

### Flyt aftaler og opgaver

I månedsvisningen kan du trække en aftale eller opgave til en anden dag. Tid, varighed, farve, lokation og opgavens status følger med. Afslut **Markér flere dage** først. Højreklik og vælg **Flyt til dato…** for at vælge en dato i en anden måned.

I journalen kan du trække en blok op eller ned på tidslinjen. Den nye tid vises i kvarterer, og aftalen beholder sin varighed. Slip uden for tidslinjen eller tryk **Escape** for at annullere. Med fokus på titlen kan du også bruge **Alt+↑** eller **Alt+↓**. I en serie flyttes kun den valgte forekomst. Den bliver en selvstændig post.

At gennemse eller farvelægge kalenderen opretter ingen journaler.

Kalenderdata gemmes lokalt som månedlige Markdown-noter, eksempelvis `pip/2026/november/Power Map.md`, i egenskaben `power-map`. Egne egenskaber og noter i disse filer bevares ved ændringer, men YAML-formatering og kommentarer kan blive normaliseret. En fejl i kalenderdata vises og forhindrer overskrivning. Hvis samme dag ændres et andet sted, mens et redigeringsvindue er åbent, skal dagen åbnes igen før gemning.

Årlige visioner gemmes i `pip/2026/Power Map.md` under egenskaben `power-map-year`. Årsnoten oprettes først, når en vision gemmes. Egne noter og egenskaber bevares, og samtidige ændringer af samme vision afvises, så nyere tekst ikke overskrives. Knappen **↶** (**Hent gemt vision**) erstatter kladden med den gemte tekst; kopiér først kladden, hvis du vil bruge den igen.

## Projekter i PowerMap

Åbn **PowerMap → Projekter** eller **Indstillinger → pip → Tilpas projekter**. Vælg en projektfarve, fx Arbejde, TFB eller Streaming. Du kan omdøbe farver under **Tilpas farver**. Tilknytningerne følger farvens id, så du kan ændre navn og nuance senere.

Forbindelserne er valgfrie og er som udgangspunkt slået fra. Arbejdsdage og streams ligger som ekstra markeringer i kalenderen og vises i dagens oversigt. De ændrer hverken dagens farve eller dine aftaler. De følger heller ikke med, når du kopierer dage. På en smal skærm viser kalenderen korte markeringer, fx **Ko** for kontor og **▶** for stream. Åbn dagen for at se detaljer.

### Arbejdsdage fra Outlook

Vælg arbejdsfarven og **Arbejdsdage i Outlook**. Du kan bruge **Brug uden login** til at registrere dage manuelt. Én arbejdsplan kan være aktiv pr. enhed og boks. Arbejdsdage kræver Obsidian 1.11.4 eller nyere.

1. Afklar med din it-afdeling, om du må bruge en godkendt [offentlig klient i Microsoft Entra](https://learn.microsoft.com/en-us/entra/identity-platform/scenario-desktop-app-registration) med enhedslogin. Den skal have delegeret adgang til **Calendars.Read** og **offline_access**. Microsoft kræver denne kalenderadgang til [Outlooks indbyggede arbejdsplan](https://learn.microsoft.com/en-us/graph/api/workhoursandlocationssetting-occurrencesview?view=graph-rest-1.0), selv om pip kun beder om start, slut og typen af arbejdsplacering. Adgangen er bredere end de data, pip bruger.
2. Angiv lejer-id og program-id. Begge er GUID’er. Du skal ikke indtaste en klienthemmelighed, en adgangskode eller et token i pip. Vælg **Log ind med Microsoft**, følg linket til Microsoft, og indtast kun den kode, du selv lige har bedt om. Kontrollér programnavn og rettigheder. Lad vinduet stå åbent, indtil login er færdigt.
3. Åbn den ønskede måned. Vælg **Arbejdsdage** for at se antal, rette datoer eller hente på ny. I årsvisningen viser oversigten, hvor mange måneder der er hentet. Vælg **Hent hele året** for at udfylde resten. En manuel rettelse gælder, indtil du vælger den øverste mulighed i datofeltet igen.

**Kontor**, **Fjernarbejde** og **Fravær** følger [arbejdsplanen](https://learn.microsoft.com/en-us/graph/api/resources/workplanoccurrence?view=graph-rest-1.0). Flere forskellige placeringer samme dag giver **Blandet**. Kontrollér de faktiske kørselsdage, før du bruger tallene. En planlagt kontordag viser ikke, om du kørte på arbejde.

Arbejdsplanen angiver ikke altid årsagen til fravær. Hvis du slår kategorier til ved login, læser pip også [heldagsaftaler i standardkalenderen](https://learn.microsoft.com/en-us/graph/api/calendar-list-calendarview?view=graph-rest-1.0) med start, slut, kategorier og status for heldag og aflysning. Den genkender bl.a. kategorierne **Ferie**, **Helligdag**, **Syg** og **Sygdom**. De har forrang for arbejdsplaceringen. Hvis oplysningerne kun findes i aftalens titel, kan du rette dagen manuelt. Ingen opslag beder om mødeemner, beskrivelser, konkrete lokaler eller deltagere.

Microsoft modtager loginoplysninger via sin egen loginside. pip sender adgangstoken, periode og feltvalg til Microsoft Graph. pip bruger Obsidians lager til hemmeligheder til fornyelsestokenet. Kun status pr. dato, rettelser og forbindelsens indstillinger gemmes i enhedens lokale lager for boksen. Disse arbejdsdage ligger uden for Markdown-noterne. Ved åbning af en måned eller dagsoversigt genbruges hentede data i en time. Ved netfejl bevares den tidligere visning. Vælg **Arbejdsdage → Forbindelse → Afbryd og ryd arbejdsdage** for at fjerne forbindelsen og slette de lokale arbejdsdage inklusive rettelser. Tilbagekald eventuelt også programmets adgang hos Microsoft.

### Forgejo og TFB

1. Vælg projektfarven og indsæt projektadressen, fx `https://git.eksempel.dk/tfb/spil`. For et privat projekt skal du bruge et [Forgejo-token med læseadgang til issues](https://forgejo.org/docs/latest/user/token-scope/) begrænset til det relevante projekt. Tokenet kræver Obsidian 1.11.4 eller nyere og gemmes sammen med projektadressen i Obsidians lager til hemmeligheder. Vælg **Gem projekt**.
2. Opret en opgave eller aftale på den ønskede dato og vælg projektfarven. Vælg **Vælg issue**, søg eller blad gennem åbne issues og vælg det relevante. En tom titel udfyldes med nummer og titel. Din egen titel og eventuelle lokation bevares.
3. Åbn issue-linket fra dagen, journalen eller huskelisten. Du kan også højreklikke på posten i PowerMap og vælge **Åbn issue i Forgejo**. Vælg **Fjern link** ved redigering for at fjerne tilknytningen.

Ved åbning af listen og søgning sender pip projektnavn, søgeord, sidetal og eventuelt token til [Forgejo-serverens API](https://forgejo.org/docs/latest/user/api/usage/). pip gemmer kun det valgte link og titlen i opgaven eller aftalen. Husk at disse oplysninger kan synkroniseres med din boks. Afkrydsning i pip ændrer ikke dit issue eller dit Kanban-board. Ryd projektadressen og gem, hvis forbindelsen skal fjernes. Tilbagekald tokenet i Forgejo, hvis du ikke længere bruger det.

### Streamplan fra Twitch

1. Opret og redigér udsendelser på Twitch. Vælg din streamingfarve i **Projekter**. Indsæt linket til Twitch-kalenderen fra kanalens tidsplan eller kanalens numeriske id, og vælg **Gem projekt**. Et almindeligt kanalnavn er ikke et numerisk id.
2. Åbn **Streamplan** i PowerMap, vælg de syv dage, du vil dele, og gennemse listen. Brug **Hent fra Twitch**, hvis du netop har ændret tidsplanen. Den offentlige kalender kan være forsinket.
3. **Kopiér til Discord** giver en besked med [tidsstempler i seerens tidszone](https://docs.discord.com/developers/reference#message-formatting). **Kopiér HTML** giver en ugeliste med tidszone og links til din hjemmeside. Indsæt selv teksten det ønskede sted. Begge er øjebliksbilleder. **Kopiér kalenderlink** giver seerne Twitchs kalenderadresse, så de kan abonnere på opdateringer.

pip læser [Twitchs offentlige kalender](https://dev.twitch.tv/docs/api/reference/schedule) uden login og sender kun det konfigurerede kanal-id til Twitch. Kalenderen hentes, når du åbner PowerMap, dagens oversigt eller streamplanen. Den genbruges i hukommelsen i op til en time. Kun udsendelser fra Twitch bruges i delingsfunktionen. Der sendes ingen beskeder til Discord, ingen data til din hjemmeside og ingen af dine egne aftaler til Twitch. Ryd kalenderfeltet og vælg **Gem projekt** for at afbryde.

## Opdatering fra PowerYou

Den gemte rodmappe bliver brugt som før. I en ny boks er standardmappen `pip`. Uden en gemt sti bruger pluginet den eksisterende mappe `PowerYou`, hvis der endnu ikke er en `pip`-mappe. Navneskiftet flytter ingen noter.

Opdatér pluginet på alle enheder og en eventuel MCP-server, før du opretter nye noter. Nye journaler og huskelister bruger `pip-day` og `pip-tasks`. Ældre noter beholder `power-you-day` og `power-you-tasks` ved redigering. Både `obsidian://pip-map` og det tidligere `obsidian://power-you-map` åbner PowerMap. Har du egne CSS-udsnit, skal du ændre klassepræfikset `py-` til `pip-`.

## Eksisterende journaler

En ældre indstilling med `PowerYou/Journal` som journalmappe giver rodmappen `PowerYou`. Eksisterende journaler genkendes både i den gamle Journal-mappe og i de tidligere flade og numeriske datostrukturer. Når en dato åbnes gennem pip, flyttes filen til den nye placering, eksempelvis `PowerYou/2026/november/01. november - søndag.md`.

En tidligere kalendernote som `PowerYou/Power Map/2026/november.md` flyttes til `PowerYou/2026/november/Power Map.md`, når måneden åbnes i kalenderen. Tomme måneder oprettes først ved gemning. Flytninger sker gennem Obsidian og bevarer filens indhold og identitet, så åbne editorer og links kan følge med.

Hvis en fil allerede findes på den nye placering, bruges den; andre kopier overskrives eller sammenflettes ikke. Egne overskrifter, notetekst og tidligere registreringsdata omskrives ikke. Gamle mapper med resterende filer bevares, indtil filerne åbnes og flyttes. En senere manuel ændring af rodmappen flytter ikke automatisk alle noter fra en vilkårlig gammel mappe.

Når du åbner en eksisterende journal gennem pip, fjernes standardlinket til PowerMap øverst i noten. Den gamle datoblok og de oprindelige standardlinks erstattes af **Dagens overblik**, hvis oversigten mangler. Egne links og resten af noten bevares. Kommandoen **pip: Indsæt link til PowerMap** kan indsætte linket manuelt; i en journal bruges datoen fra filens placering, ellers dags dato.

## Udvikling og installation

Brug npm og en aktuel LTS-version af Node.js:

```bash
npm install
npm run build
npm run lint
npm test
```

`npm run dev` genbygger automatisk under udvikling. Det færdige plugin består af `main.js`, `manifest.json` og `styles.css` i boksens `.obsidian/plugins/PowerYou/`. Obsidian viser navnet **pip**. Det tekniske plugin-id er stadig `PowerYou`, så dine genveje og indstillinger virker efter opdateringen. Genererede filer og `node_modules` medtages ikke i Git.

pip kræver Obsidian 1.7.2 eller nyere. Det eneste automatiske netværkskald er det valgfrie citat fra ZenQuotes. Noterne forbliver tilgængelige, hvis pluginet deaktiveres.

De automatiske test dækker datoer, mapper, skabelonen, deeplinks, flytning af ældre journaler og kalendere, dagsoversigt, refleksioner, påmindelser, gentagelser, afkrydsninger, rute- og mødelinks, aftalefarver, farveindstillinger, flermarkering og kalenderlagring med en simuleret Obsidian-vært. Se [den manuelle testliste](docs/manual-testing.md) for kontrol på computer og mobil.
