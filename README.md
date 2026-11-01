# PowerYou

En dansk daglig journal og Power Map-kalender i Obsidian. Journalen åbnes direkte som en almindelig Markdown-note. Datonavigationen er skjult til daglig og kan åbnes ved journalens titel eller med den diskrete **Dato**-knap.

## Kom i gang

1. Genindlæs Obsidian, og aktivér **PowerYou** under **Indstillinger → Fællesskabsplugins**.
2. Vælg journalikonet, eller kør **PowerYou: Åbn dagens journal**.
3. Skriv i journalen med Obsidian-editoren. Peg på journalens titel, eller vælg **Dato**, for at vise datovælgeren, pilene og **I dag**.

Hver dato har sin egen fil efter formatet `YYYY/MMMM/DD. MMMM - dddd`. Måneds- og ugedagsnavne er altid danske, også hvis enhedens sprog er engelsk:

```text
PowerYou/
└── 2026/
    ├── november/
    │   ├── Power Map.md
    │   ├── 01. november - søndag.md
    │   └── 02. november - mandag.md
    └── december/
        ├── Power Map.md
        └── 01. december - tirsdag.md
```

Mapper og noter oprettes først, når du vælger at åbne en dato. Journal og kalender deler rodmappe, som kan ændres under PowerYous indstillinger. Der er ingen ekstra Journal-mappe i den nye struktur.

## Journalens indhold

Skabelonen følger den oprindelige journal: taknemmelighed, opgaver, **Mad til i morgen?**, dagens forløb, sejre og forbedringer. De to oprindelige links til kalenderen og registreringsarket er bevaret med danske navne. De åbnes kun, hvis du vælger dem; PowerYou henter ingen data fra dem.

På computer åbner navigationen, når musen peger på journalens indbyggede titel eller titlen øverst i panelet. Den lukker igen, når musen forlader området, men bliver åben, mens du bruger et felt. Et klik på **Dato** holder den åben; klik igen eller udenfor for at lukke.

På mobil vælger du **Dato**. Med tastaturet kan du bruge Tab og åbne knappen med Enter eller mellemrum. Escape lukker navigationen og flytter fokus tilbage til **Dato**. Hvis temaet skjuler journalens titel, er knappen stadig tilgængelig.

Datonavigationen ligger i en lille `power-you`-kodeblok øverst i noten. Den vises i læsevisning og i direkte forhåndsvisning, når markøren er uden for blokken. I kildevisning vises blokkens Markdown-kode. Resten af journalen redigeres som almindelig tekst og afkrydsningsfelter.

Journalen og Power Map åbnes som almindelige faner. Alle plugintekster er danske. Enhedens native dato- og tidsvælgere bruges også på mobil.

## Power Map

Åbn **PowerYou: Åbn Power Map** fra kommandopaletten eller kalenderikonet. Kalenderen viser en måned fra mandag til søndag. Brug pilene, månedsvælgeren eller **I dag** til at navigere. Den henter ingen data fra Google Sheets.

Vælg en dag for at redigere:

- **Dagens vigtigste:** dato og hovedtitel vises på samme farvede linje. Lange titler forkortes i kalenderen, men kan læses fuldt i dagsvinduet.
- **Det sker også:** flere aftaler med titel og valgfrit tidspunkt. Aftaler med tidspunkt vises i tidsrækkefølge under hovedtitlen.
- **Åbn journal:** gemmer dine kalenderændringer og åbner dagens journal i en ny fane. Journalen bruger fortsat dit danske filnavneformat.

På smalle skærme viser dagene hovedtitlen og antal aftaler; vælg dagen for at se og redigere alle detaljer. Farveforklaringen flytter under kalenderen, når der er mindre plads.

**Farveforklaring** viser, hvad dine farver betyder. Vælg **Tilpas farver** i kalenderen eller under PowerYous indstillinger for at ændre navne, vælge præcise farver og tilføje dine egne kategorier. Farverne har faste id’er, så en ændring af navn eller farve også vises på tidligere dage uden at omskrive kalendernoterne.

**Skjul** fjerner en farve fra nye valg. Gamle markeringer bevares, og farven vises stadig i forklaringen i de måneder, hvor den bruges. Du kan vælge **Vis** for at tage den i brug igen. Teksten i dagsoverskriften tilpasses automatisk, så den kan læses på både lyse og mørke farver. Farveindstillingerne gemmes gennem Obsidian sammen med pluginets øvrige indstillinger.

For hurtigt at markere flere dage:

1. Vælg **Markér flere dage**.
2. Klik eller tryk på de enkelte dage. På computer kan du også trække med musen eller bruge Shift-klik fra den sidst valgte dag.
3. Vælg **Redigér markering**, vælg en farve og/eller skriv en fælles hovedtitel, og gem.

Markeringen kan fortsætte i næste måned, og du kan ændre op til 366 dage ad gangen. Kun de felter, du ændrer, gemmes; de enkelte dages aftaler bevares. **Ingen farve** fjerner en tidligere farve. **Ryd hovedtitler** fjerner titlerne, når ændringen gemmes. **Ophæv markering** fjerner selve markeringen uden at ændre kalenderdata.

Fra journalens **Dato**-menu kan du vælge **Power Map** for at åbne kalenderen på journalens måned. At gennemse eller farvelægge kalenderen opretter ingen journaler.

Kalenderdata gemmes lokalt som månedlige Markdown-noter, eksempelvis `PowerYou/2026/november/Power Map.md`, i egenskaben `power-map`. Egne egenskaber og noter i disse filer bevares ved ændringer, men YAML-formatering og kommentarer kan blive normaliseret. En fejl i kalenderdata vises og forhindrer overskrivning. Hvis samme dag ændres et andet sted, mens et redigeringsvindue er åbent, skal dagen åbnes igen før gemning.

## Eksisterende journaler

Den tidligere standardmappe `PowerYou/Journal` opdateres til `PowerYou`. Eksisterende journaler genkendes både i den gamle Journal-mappe og i de tidligere flade og numeriske datostrukturer. Når en dato åbnes gennem PowerYou, flyttes filen til den nye placering, eksempelvis `PowerYou/2026/november/01. november - søndag.md`.

En tidligere kalendernote som `PowerYou/Power Map/2026/november.md` flyttes til `PowerYou/2026/november/Power Map.md`, når måneden åbnes i kalenderen. Tomme måneder oprettes først ved gemning. Flytninger sker gennem Obsidian og bevarer filens indhold og identitet, så åbne editorer og links kan følge med.

Hvis en fil allerede findes på den nye placering, bruges den; andre kopier overskrives eller sammenflettes ikke. Egne overskrifter, notetekst og tidligere registreringsdata omskrives ikke. Gamle mapper med resterende filer bevares, indtil filerne åbnes og flyttes. En senere manuel ændring af rodmappen flytter ikke automatisk alle noter fra en vilkårlig gammel mappe.

Eksisterende `power-you`-blokke viser den skjulte datonavigation med adgang til Power Map. Mangler en note blokken, kan du bruge **PowerYou: Indsæt datovælger**. Notens dato findes ud fra filens placering; uden for journalmappen bruges dags dato. En dato som `2026-11-01` i blokken kan også angive dagen direkte.

## Udvikling og installation

Brug npm og en aktuel LTS-version af Node.js:

```bash
npm install
npm run build
npm run lint
npm test
```

`npm run dev` genbygger automatisk under udvikling. Det færdige plugin består af `main.js`, `manifest.json` og `styles.css` i boksens `.obsidian/plugins/PowerYou/`. Projektet ligger allerede i denne mappe, så en bygning og genindlæsning er nok. Genererede filer og `node_modules` medtages ikke i Git.

PowerYou kræver Obsidian 1.7.2 eller nyere og bruger ingen netværkskald. Noterne forbliver tilgængelige, hvis pluginet deaktiveres.

De automatiske test dækker datoer, mapper, skabelonen, genåbning, flytning af ældre journaler og kalendere, farveindstillinger, datonavigation, flermarkering, kalenderlagring og kobling til journaler med en simuleret Obsidian-vært. Se [den manuelle testliste](docs/manual-testing.md) for kontrol på computer og mobil.
