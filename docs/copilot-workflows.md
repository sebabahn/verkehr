# Copilot-Workflows

## Ablauf

1. Bei jedem neuen Issue erstellt der Agent eine Bewertung und einen
   Umsetzungsplan als Kommentar. Auch externe Personen können einen Lauf
   auslösen. Der Kommentar ist ein Vorschlag und keine Freigabe.
2. Das Label `ready-for-agent` kennzeichnet ein Issue zur Vorbereitung, löst
   aber keine Zuweisung aus. Eine berechtigte Person prüft Issue und Plan. Unter **Actions →
   Copilot-Umsetzung freigeben → Run workflow** auf `main` werden die
   Issue-Nummer und die numerische Kommentar-ID angegeben. Die Kommentar-ID
   steht am Ende des Kommentarlinks nach `#issuecomment-`.
3. Der Lauf prüft die Herkunft des Plans und zeigt einen Link im
   Job-Summary an. Eine für das Environment `copilot-implementation`
   berechtigte Person prüft den verlinkten Plan und gibt den wartenden Job
   ausdrücklich frei oder lehnt ihn ab. Fehlt die Schutzregel oder ist keine
   Freigabe für diesen Lauf nachweisbar, erfolgt keine Zuweisung.
4. Nach der Freigabe weist der Workflow Copilot dem Issue mit Zielbranch `dev`
   zu. GitHub erstellt den Agent-Branch und einen PR. Issue-Titel, -Text und
   Plan dürfen zwischen Vorbereitung und Zuweisung nicht geändert werden;
   andernfalls muss ein neuer Lauf gestartet und freigegeben werden.
5. Ein Mensch prüft den PR, insbesondere Workflow- und Sicherheitsänderungen.
   Nach erfolgreicher CI und vorgeschriebenem Review wird manuell nach `dev`
   gemerged. Releases gelangen über einen separat geprüften PR von `dev` nach
   `main`. Es gibt keinen automatischen Merge und kein automatisches Deployment.

Bei Fehlern den Actions-Lauf und gegebenenfalls die Copilot-Sitzung prüfen.
Eine erfolgreiche API-Zuweisung bedeutet noch nicht, dass die Umsetzung oder
der PR erfolgreich ist. Ein erneuter Versuch erfordert einen **neuen**
Workflow-Start und eine neue Freigabe; Actions-Reruns werden absichtlich
abgelehnt. Ist Copilot bereits zugewiesen, startet der Workflow keinen weiteren
Auftrag. Pro Issue sind gleichzeitige Zuweisungsläufe begrenzt; GitHub Actions
kann dabei ältere wartende Läufe ersetzen.

## Einrichtung und Rollout

Die Dateien im Repository richten GitHub-Einstellungen **nicht** selbst ein.
Für die folgenden Schritte sind gegebenenfalls Repository- und
Abrechnungsadministratorrechte notwendig.

1. GitHub Actions, GitHub Copilot und Copilot Coding Agent für Repository und
   zugehöriges Konto aktivieren. Lizenz, Copilot-Richtlinien und
   Abrechnungsberechtigung prüfen.
2. Unter **Settings → Environments** `copilot-implementation` anlegen.
   **Required reviewers** mit mindestens einer tatsächlich verfügbaren
   berechtigten Person konfigurieren. Möglichst Self-Review und Administrator-
   Bypass deaktivieren und Deployments auf den geschützten Branch `main`
   begrenzen. Reviewer müssen vor Freigabe das verlinkte Issue und den
   konkreten Plan lesen. Ohne aktivierte Required Reviewers bleibt die
   Zuweisung blockiert; ein allein durch den Workflow automatisch angelegtes
   Environment genügt nicht.
3. Ein zeitlich begrenztes, feingranulares persönliches Token eines Kontos mit
   Copilot-Zugriff und Zugriff auf dieses Repository erstellen. Für die
   Copilot-Zuweisung verlangt GitHub Metadata: Read sowie Actions, Contents,
   Issues und Pull requests: Read and write. Das Token als **Environment
   secret** `COPILOT_ASSIGNMENT_TOKEN` in `copilot-implementation` hinterlegen,
   nicht als Repository-Secret. Der Workflow liest damit auch die
   Environment-Regeln und die Freigabehistorie. Ablaufdatum, Verantwortliche
   und Rotation festlegen. Niemals Token in Issues, Logs oder Dateien schreiben.
4. Für den Agentic Workflow im persönlichen Repository ein separates
   `COPILOT_GITHUB_TOKEN` als Actions-Repository-Secret einrichten: GitHub
   dokumentiert hierfür ein feingranulares Benutzertoken mit
   **Copilot Requests: Read**. Für Organisationskonten kann stattdessen eine
   geeignete Organisationsrichtlinie und `copilot-requests: write` nötig sein;
   die aktuelle GitHub-Dokumentation beachten. Das Inferenz-Token nicht für
   die Zuweisung wiederverwenden.
5. `main` und `dev` durch Branch Protection oder Rulesets schützen: PRs und
   mindestens ein unabhängiges menschliches Review, den erfolgreichen CI-Check
   `Syntax und Workflow-Tests`, veraltete Reviews bei neuen Commits verwerfen,
   direkte Pushes und Force-Pushes verhindern und keinen automatischen Merge
   aktivieren. Schutzregeln und benötigte Berechtigungen nach Einrichtung
   tatsächlich prüfen. Copilot-PRs müssen vor dem Ausführen von Actions
   gegebenenfalls mit **Approve and run workflows** freigegeben werden.
   Die Person, die Copilot zugewiesen hat, kann dessen PR nicht als
   vorgeschriebenes Review freigeben; gegebenenfalls wird eine weitere Person
   benötigt.
6. Die Änderungen über einen geprüften PR bereitstellen. `main` und `dev`
   sind derzeit auseinanderentwickelt; nicht ungeprüft zusammenführen. Der
   Standardbranch `main` enthält bereits
   `.github/workflows/ai-issue-triage.yml` und
   `.github/prompts/issue-triage.prompt.yml`, die auf `dev` fehlen. In dem PR,
   der den neuen Workflow auf `main` aktiviert, **beide alten Dateien
   ausdrücklich entfernen**; ein gewöhnlicher Merge von `dev` entfernt diese
   nur auf `main` vorhandenen Dateien nicht automatisch. Andernfalls würden
   beide Triage-Workflows laufen. Beide Agentic-Dateien `issue-plan.md` und
   `issue-plan.lock.yml` müssen zusammen auf dem Standardbranch liegen.
   Anschließend die Workflow-Konfiguration kontrolliert mit `dev`
   synchronisieren, ohne bestehende Produktänderungen zu überschreiben.
7. Mit einem Test-Issue und einem Test-PR prüfen: Kommentar und Plan entstehen,
   der Job wartet wirklich auf Freigabe, eine Ablehnung startet keinen Agenten,
   nach Freigabe entsteht ein PR gegen `dev`, und die Pflichtchecks laufen.
   Ohne konfiguriertes Secret oder Schutzregel darf keine Zuweisung erfolgen.
   Solange diese Tests nicht erfolgreich sind, ist der Ablauf nicht produktiv.

## Kosten und Schutz

Das öffentliche `issues.opened`-Ereignis lässt auch fremde Issues und damit
absichtlich oder unbeabsichtigt viele Läufe zu. `max-ai-credits` begrenzt den
Agenten auf 80 AI Credits, die separate Threat Detection auf 20 AI Credits;
GitHub schätzt 100 AI Credits auf etwa 1 US-Dollar. Das sind technische
Einzelbudgets, keine garantierte Obergrenze für die gesamte Rechnung: Nutzung
außerhalb dieser beiden Phasen, Abweichungen in der Kostenerfassung, Actions-
Minuten und die Implementierungssitzungen kommen gegebenenfalls hinzu.
Ein passendes GitHub-Abrechnungsbudget mit Warnungen gesondert einrichten und
überwachen. Soweit verfügbar, für abrechenbare Nutzung einen Budget-Stopp
aktivieren; Warnungen allein stoppen keine Nutzung. Bei Missbrauch den
Workflow in Actions deaktivieren und das Budget beziehungsweise die
Abrechnung kontrollieren.

Der Agent verwendet Lesezugriffe und einen begrenzten Safe Output; Threat
Detection und Firewall bleiben aktiviert. Issue-Inhalte sind nicht vertrauens-
würdig und KI-Ausgaben können falsch oder manipuliert sein. Menschliches
Review und Branch-Schutz bleiben erforderlich. Das Zuweisungstoken befindet
sich nicht im Agentenlauf. Änderungen an Workflows, Schutzregeln, Agent-Prompts
und dem Environment verdienen besondere Prüfung.

## Pflege und lokale Prüfungen

Den Quellworkflow mit der dokumentierten CLI-Version kompilieren und beide
Dateien gemeinsam ändern:

```sh
gh extension install github/gh-aw
gh aw version
gh aw compile issue-plan
node --test .github/scripts/*.test.mjs
for file in js/*.js sw.js .github/scripts/*.mjs; do node --check "$file"; done
php -l proxy.php
```

Die aktuelle Lock-Datei wurde mit `gh aw` v1.4.8 erzeugt. Ein CLI-Update kann
die generierten Actions, Container und Berechtigungen ändern; den Diff
überprüfen und die Lock-Datei erneut kompilieren. CI prüft derzeit
JavaScript-/PHP-Syntax und die Freigabelogik, aber keinen echten
Anwendungs-Build: `npm run build` gibt nur Text aus. Die vorhandene
`npm run lint`-Konfiguration ist nicht automatisch als funktionierender
Qualitätscheck vorausgesetzt.

`actionlint` v1.7.12 prüft die beiden handgeschriebenen Actions-Workflows.
Für die generierte Lock-Datei meldet es derzeit GitHub-Actions-Funktionen
(`concurrency.queue`, `cache-mode` und `job.workflow_ref`/`workflow_sha`) als
unbekannt, obwohl GitHub sie dokumentiert. Die Prüfung der Lock-Datei mit
dieser Version ist deshalb nicht erfolgreich und ersetzt keinen tatsächlichen
GitHub-Probelauf.

Weitere Informationen: [Agentic Workflows](https://docs.github.com/en/copilot/concepts/agents/about-github-agentic-workflows),
[Copilot-Zuweisung per API](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/use-cloud-agent-via-the-api),
[Environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments),
[Budgets](https://docs.github.com/en/billing/concepts/budgets-and-alerts).
