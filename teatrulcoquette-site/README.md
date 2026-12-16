# Teatrul Coquette – site nou (static)

Site static (HTML + CSS + JavaScript, fără framework), responsive, gata de publicat pe GitHub Pages sau pe orice găzduire.

## Ce găsiți în arhivă

| Folder / fișier | Ce conține |
|---|---|
| `data/program.json` | **Programul** (data, ora, spectacolul, prețul, linkul de bilete). |
| `data/spectacole.json` | **Spectacolele**: texte, distribuție, premii, presă, video, stagiune/arhivă. |
| `data/site.json` | Adresă, telefoane, e-mailuri, rețele sociale, bilete, newsletter, cookie. |
| `src/pagini/` | Textele paginilor Despre noi, Cursuri (RO/EN/DE), Atelierul de povești, Noutăți. |
| `img/spectacole/<spectacol>/` | `afis.jpg` + `galerie/01.jpg…` (fotografiile sunt preluate automat). |
| `tools/build.mjs` | Scriptul care regenerează paginile HTML din fișierele de mai sus. |
| `index.html`, `program/`, `spectacole/`… | Paginile gata generate (se pot publica direct). |
| `*.html` din rădăcină (ex. `panica.html`) | Redirecționări de la adresele site-ului vechi, ca linkurile vechi să meargă. |

## Cum actualizați programul (cel mai des)

1. Deschideți `data/program.json` și adăugați o linie pentru fiecare reprezentație:
   ```json
   { "data": "2027-03-14", "ora": "19:00", "spectacol": "panica", "pret": 60, "bilete": "https://www.kompostor.ro/evenimente/..." }
   ```
   `spectacol` este „slug-ul” din `data/spectacole.json` (ex. `frida-kahlo-viva-la-vida`). Opțional: `"nota": "Premieră"`, `"sold_out": true`.
2. Publicați fișierul. **Atât.** Paginile citesc programul direct din JSON, iar reprezentațiile trecute dispar singure.

Pentru un spectacol nou sau pentru texte modificate, editați `data/spectacole.json` (sau `src/pagini/*.html`), puneți afișul în `img/spectacole/<slug>/afis.jpg` (și varianta mică `afis-mic.jpg`, ~480 px lățime), apoi regenerați paginile:

```
node tools/build.mjs
```

(Node.js 18+ de pe nodejs.org; nu trebuie instalat nimic altceva.) Pe GitHub Pages pasul acesta se face automat.

Pentru a vedea site-ul pe calculator: `python -m http.server 8000` în folderul site-ului, apoi deschideți http://localhost:8000.

## Publicare pe GitHub Pages (recomandat, gratuit)

1. Creați un cont pe github.com și un depozit nou (ex. `teatrulcoquette-site`).
2. Încărcați tot conținutul arhivei (butonul **Add file → Upload files**, trageți toate fișierele și folderele, inclusiv `.github`, `CNAME`, `.nojekyll`).
3. În depozit: **Settings → Pages → Build and deployment → Source: GitHub Actions**. Fluxul `.github/workflows/pages.yml` construiește și publică site-ul la fiecare modificare și o dată pe zi.
4. **Domeniul teatrulcoquette.ro**: în **Settings → Pages → Custom domain** scrieți `www.teatrulcoquette.ro` (fișierul `CNAME` există deja) și bifați **Enforce HTTPS** după ce certificatul e emis.
   La firma unde e înregistrat domeniul, setați înregistrările DNS:
   - `www` → **CNAME** → `<utilizator>.github.io`
   - `@` (domeniul fără www) → **A** → `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
5. După câteva minute (DNS poate dura până la 24 h), site-ul e live. Actualizările ulterioare: editați `data/program.json` direct pe github.com (creionul ✏️ → **Commit changes**).

## Publicare pe o găzduire obișnuită (cPanel, FTP)

1. Pe calculator rulați `node tools/build.mjs` dacă ați modificat ceva în `data/` sau `src/`.
2. Încărcați prin FTP / File Manager **tot conținutul** folderului în `public_html` (sau folderul rădăcină al domeniului `teatrulcoquette.ro`). Folderele `tools/`, `src/` și `.github/` pot lipsi de pe server.
3. Fișierul `.htaccess` inclus (servere Apache) face redirecționări 301 de la paginile vechi, forțează `https://www.` și activează compresia/cache-ul. Activați certificatul SSL gratuit (Let's Encrypt) din panoul de găzduire.
4. Pentru program puteți încărca doar `data/program.json` – vizitatorii văd imediat programul nou. Datele pentru Google (TheaterEvent) și varianta fără JavaScript se actualizează când regenerați paginile (`node tools/build.mjs`) și le reîncărcați; e bine să faceți asta o dată pe lună.

## După lansare

- Trimiteți `https://www.teatrulcoquette.ro/sitemap.xml` în Google Search Console.
- Testați o pagină de spectacol în „Rich Results Test” (Google) – datele structurate `TheaterEvent` sunt incluse automat pentru fiecare reprezentație.
- Popup-ul de newsletter Mailchimp (același ca pe site-ul vechi) apare pe paginile Contact și Noutăți. Dacă doriți un formular fix de abonare în subsolul tuturor paginilor, copiați din Mailchimp codul „Embedded form” și trimiteți-l webmasterului (formularul găzduit vechi nu mai răspunde).
