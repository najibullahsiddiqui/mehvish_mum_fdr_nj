# Explainer Studio: production-grade plan

26 December 2026. Owner request: plan, phir code, phir video, phir check.

## Goal

Ek topic se publish-ready package: research (sources), script, video (16:9), Short (9:16), thumbnail, description, quality report. Upload owner khud karega. Kuch bhi apne aap publish nahi hota.

## App abhi kahan hai

| Hissa | Halat |
|---|---|
| Planning, ideas, calendar, research tables | Database mein hain, par research local 3B model ya mock se aata hai |
| Script engine (`src/lib/script`, `src/lib/creative`) | Sirf chhote vertical videos; quality gate ne kamzor script ko 4.9/5 pass kiya |
| Render (FFmpeg + AI images) | Chehre badalte hain, blur aata hai |
| Explainer engine (naya) | 66 s pilot bana; web app se juda nahi, 10 drawing elements |
| Tests | 1 test fail (`orphan-cleanup`, Windows junction) |
| Tracker | CP2-03 se CP2-09 sab `IN_PROGRESS` |

## Faisle

1. Channel ke videos explainer engine se banenge (code se drawing). AI images wala raasta jaisa hai waisa rahega.
2. Research aur script Claude (Claude Code) likhta hai, app usse **check** karti hai. Koi paid API nahi.
3. Har topic ek folder jaisa data hai: `content/explainers/<id>.json` (script + sources). Git mein history rehti hai, database migration ka risk nahi. Database se jodna baad ka phase hai.
4. "Production grade" ka matlab: jo galat hai woh render hi na ho, har render dobara ban sake, aur owner app mein dekh kar approve kare.

## Script ke formats

| Format | Sawaal | Beats (is order mein) |
|---|---|---|
| `wage` | Ek din ki kamaai se kya milta tha? | hook, question, work, pay, prices, squeeze, twist, payoff |
| `day-in-life` | X ka ek din kaisa tha? | hook, question, morning, work, money, evening, payoff |
| `how-did-they` | Bina Y ke log kaise karte the? | hook, question, problem, method, cost, limits, payoff |
| `myth-check` | Kya yeh baat sach hai? | hook, myth, evidence, verdict, nuance, payoff |
| `short` | Ek sawaal, ek jawab (60 s se kam) | hook, answer, payoff |

## Script ke niyam (fail = render band)

- Har beat maujood aur sahi order mein.
- Har number wale scene ka source; source ka URL aur note.
- Koi 5-shabd ka hissa dobara nahi. Scene 45 shabd se lamba nahi.
- Hook 25 shabd se chhota.
- Lambai format ke andar: long 6 se 12 minute, short 60 second tak.
- Chetavni (rokti nahi): ek hi background 4 scene lagataar, ek scene mein koi nayi cheez nahi aati.

## Phases

| # | Kaam | Ho gaya kab maanenge |
|---|---|---|
| E1 | Formats aur script checks | Tests pass; galat script rukti hai |
| E2 | Zyada drawing elements, camera, voice cache, progress | Dobara render sirf badle hue scene ki voice banata hai |
| E3 | Short (9:16), thumbnail, chapters, description | Sab ek command se banta hai |
| E4 | Quality report (audio, black frames, lambai, script) | Har render ke saath `quality.json` |
| E5 | App mein `/studio` page: content plan, scripts, check result, sources, player, approve | Browser mein chalta hai |
| E6 | Pehla poora Rome video (6+ minute) | Owner dekh kar notes de |
| E7 (baad mein) | Database/`/library` se jodna, background music, YouTube upload (owner ki har baar haan ke saath), analytics se seekhna, `orphan-cleanup` test theek karna | Alag se |

## Check (owner ke saath)

- Video poora sunna: pronunciation, raftaar, boring hissa kahan hai.
- Teen daave chun kar source link khol kar milana.
- Thumbnail aur title: kya aap khud click karenge?
- Faisla: `/studio` mein Approve ya notes.

## Simaayein

Intel Iris Xe aur 16 GB RAM: AI video nahi. Awaaz synthetic hai (Kokoro, English). Hindi explainer is plan mein nahi. Retention ya views ka koi daava nahi kiya ja sakta.
