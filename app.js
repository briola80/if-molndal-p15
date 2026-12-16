function getPlayerPositionValue(player) {
    if (!player || typeof player !== 'object') return '';
    return String(
        player.position ||
        player.pos ||
        player.role231 ||
        player.formationPos ||
        player.roll ||
        ''
    ).trim();
}

const firebaseConfig = {
    apiKey: "AIzaSyAcWrTZ_HIYzYKjJF-kqqbE3mY_H_BFtv4",
    authDomain: "if-molndal-p2015.firebaseapp.com",
    projectId: "if-molndal-p2015",
    storageBucket: "if-molndal-p2015.firebasestorage.app",
    messagingSenderId: "257468891040",
    appId: "1:257468891040:web:3e35ebf45230abfd9f2ec5",
    measurementId: "G-ETW86BHXL0"
};
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const CLOUD_TEAM_DOC = db.collection('teams').doc('if-molndal-p2015');

let customExercisesData = JSON.parse(localStorage.getItem('if_molndal_custom_exercises_v1')) || [];
let cloudUnsubscribe = null;
let isSavingToCloud = false;

function normalizeMatchText(value) {
    return String(value || "")
        .toLowerCase()
        .replace(/&amp;/g, "&")
        .replace(/\s+/g, " ")
        .trim();
}

function inferCoachTrulyCategoriesAndFocus(ex) {
    const rawCats = Array.isArray(ex.categories)
        ? ex.categories
        : String(ex.category || "").split(/[,/|]/);

    const text = normalizeMatchText(
        `${rawCats.join(" ")} ${ex.focus || ""} ${ex.theme || ""} ${ex.tags || ""} ${ex.name || ""} ${ex.title || ""} ${ex.desc || ""} ${ex.description || ""} ${ex.setup || ""}`
    );

    const cats = new Set(
        rawCats.map(c => String(c || "").trim()).filter(Boolean)
    );

    if (text.includes("warm") || text.includes("uppvärm") || text.includes("mobility") || text.includes("snabbhet") || text.includes("rörlighet")) {
        cats.add("Uppvärmning");
    }
    if (text.includes("goalkeep") || text.includes("målvakt") || text.includes("mv")) {
        cats.add("Målvakt");
    }
    if (text.includes("passing") || text.includes("passning") || text.includes("tillslag") || text.includes("väggpass")) {
        cats.add("Teknik");
    }
    if (text.includes("scoring") || text.includes("shooting") || text.includes("målskytte") || text.includes("avslut") || text.includes("skott")) {
        cats.add(text.includes("bana") || text.includes("course") || text.includes("circuit") ? "Teknik" : "Spel");
    }
    if (text.includes("defense") || text.includes("defence") || text.includes("försvar") || text.includes("press") || text.includes("erövra")) {
        cats.add(text.includes("spel") || text.includes("game") || text.includes("v2") || text.includes("mot") ? "Spel" : "Taktik");
    }
    if (text.includes("game") || text.includes("spel") || text.includes("match") || text.includes("1v1") || text.includes("2v2") || text.includes("3v3") || text.includes("4v2") || text.includes("5v3")) {
        cats.add("Spel");
    }
    if (text.includes("fysik") || text.includes("kondition") || text.includes("uthållighet") || text.includes("spurt")) {
        cats.add("Fysik");
    }

    if (cats.size === 0) {
        cats.add("Teknik");
    }

    let focus = String(ex.focus || ex.theme || "").trim();
    const focusNorm = normalizeMatchText(focus);

    if (!focus || focusNorm === "passing" || focusNorm === "passning") {
        if (text.includes("pass") || text.includes("tillslag")) {
            focus = "Pass/Tillslag";
        }
    } else if (focusNorm === "scoring" || focusNorm === "shooting" || focusNorm === "målskytte") {
        focus = "Avslut";
    } else if (focusNorm === "defense" || focusNorm === "defence") {
        focus = text.includes("press") ? "Presspel" : "Försvar";
    } else if (focusNorm === "goalkeeping") {
        focus = "Målvakt";
    } else if (!focus && (text.includes("pass") || text.includes("tillslag"))) {
        focus = "Pass/Tillslag";
    }

    return {
        categories: Array.from(cats),
        focus: focus || Array.from(cats)[0]
    };
}

function getExerciseCategories(ex) {
    if (!ex) return ["Teknik"];
    if (Array.isArray(ex.categories) && ex.categories.length > 0) {
        return ex.categories.map(c => String(c).trim()).filter(Boolean);
    }
    const raw = String(ex.category || '').trim();
    if (!raw) return ["Teknik"];
    return raw.split(/[,/|]/).map(c => c.trim()).filter(Boolean);
}

function getAllExercises() {
    const mainExercises = (typeof exercises !== 'undefined') ? exercises : [];
    return [...mainExercises, ...customExercisesData].map(ex => {
        const inferred = inferCoachTrulyCategoriesAndFocus(ex);
        const cats = inferred.categories;
        const fullDesc = [ex.desc, ex.description, ex.fullDesc, ex.text]
            .map(v => String(v || "").trim())
            .filter(Boolean)
            .sort((a, b) => b.length - a.length)[0] || "";

        const resolvedImage = String(
            ex.imageUrl || ex.image || ex.img || ex.diagramUrl || ex.diagram || ""
        ).trim();

        return {
            ...ex,
            name: ex.name || ex.title || "Övning utan namn",
            desc: fullDesc,
            sourceUrl: ex.sourceUrl || ex.link || ex.url || "#",
            focus: inferred.focus,
            categories: cats,
            category: cats.join(", "),
            time: ex.time || 15,
            format: ex.format || "",
            imageUrl: resolvedImage,
            setup: String(ex.setup || "").trim(),
            coachingPoints: Array.isArray(ex.coachingPoints)
                ? ex.coachingPoints
                : (typeof ex.coachingPoints === "string" && ex.coachingPoints.trim()
                    ? ex.coachingPoints.split("|").map(s => s.trim()).filter(Boolean)
                    : [])
        };
    });
}

function renderExercisePitchSvg(ex) {
window.renderExercisePitchSvg = renderExercisePitchSvg;
    const name = String(ex.name || "").trim();
    const desc = String(ex.desc || "").trim();
    const cat = String(ex.category || "Teknik");
    const focus = String(ex.focus || "");
    const text = `${name} ${desc} ${focus} ${cat}`.toLowerCase();

    let accent = "#16a34a";
    let badge = (focus || cat || "ÖVNING").toUpperCase();
    let sceneSvg = "";

    if (/straffområde|1v1.*mål|1v1.*straff|duell.*straff/.test(text)) {
accent = "#ea580c";
badge = "1V1 STRAFFOMRÅDE";
sceneSvg = `
    <rect x="196" y="22" width="84" height="80" fill="rgba(255,255,255,0.08)" stroke="#ffffff" stroke-width="1.5"/>
    <rect x="248" y="42" width="32" height="40" fill="rgba(251,146,60,0.22)" stroke="#fed7aa" stroke-width="1.5"/>
    <rect x="275" y="51" width="6" height="22" fill="#fde047"/>
    <circle cx="178" cy="62" r="5" fill="#fde047"/>
    <circle cx="212" cy="62" r="5" fill="#ef4444"/>
    <path d="M178 62 Q205 38 232 54" fill="none" stroke="#fde047" stroke-width="1.8" stroke-dasharray="4 2"/>
    <text x="24" y="108" fill="rgba(255,255,255,0.9)" font-size="8.5" font-weight="600" font-family="system-ui, sans-serif">Anfallare (gul) vs Försvarare (röd) mot mål</text>`;
    } else if (/rondo|kvadrat|4v1|4v2|5v2|3v1|6v2/.test(text)) {
accent = "#0284c7";
badge = "RONDO / YTA";
sceneSvg = `
    <rect x="92" y="26" width="116" height="72" rx="4" fill="rgba(2,132,199,0.22)" stroke="#bae6fd" stroke-width="1.6"/>
    <circle cx="96" cy="30" r="4.5" fill="#fde047"/>
    <circle cx="204" cy="30" r="4.5" fill="#fde047"/>
    <circle cx="96" cy="94" r="4.5" fill="#fde047"/>
    <circle cx="204" cy="94" r="4.5" fill="#fde047"/>
    <circle cx="150" cy="62" r="5" fill="#f87171"/>
    <line x1="100" y1="32" x2="200" y2="90" stroke="#ffffff" stroke-width="1.5" stroke-dasharray="3 2"/>
    <line x1="200" y1="32" x2="100" y2="90" stroke="#fde047" stroke-width="1.4" stroke-dasharray="3 2"/>
    <text x="24" y="108" fill="rgba(255,255,255,0.9)" font-size="8.5" font-weight="600" font-family="system-ui, sans-serif">Yta med passningsvägar och press i mitten</text>`;
    } else if (/fyramål|4 mål|fyra mål/.test(text)) {
accent = "#0d9488";
badge = "FYRAMÅLSSPEL";
sceneSvg = `
    <rect x="65" y="22" width="170" height="80" fill="rgba(13,148,136,0.18)" stroke="rgba(255,255,255,0.75)" stroke-width="1.4"/>
    <rect x="63" y="34" width="5" height="16" fill="#fde047"/>
    <rect x="63" y="74" width="5" height="16" fill="#fde047"/>
    <rect x="232" y="34" width="5" height="16" fill="#38bdf8"/>
    <rect x="232" y="74" width="5" height="16" fill="#38bdf8"/>
    <circle cx="122" cy="48" r="4.5" fill="#fde047"/>
    <circle cx="178" cy="76" r="4.5" fill="#38bdf8"/>
    <line x1="126" y1="50" x2="174" y2="74" stroke="#ffffff" stroke-width="1.5" stroke-dasharray="3 2"/>
    <text x="24" y="108" fill="rgba(255,255,255,0.9)" font-size="8.5" font-weight="600" font-family="system-ui, sans-serif">Fyra små mål – vänd spel och riktningsbyte</text>`;
    } else if (/väggspel|passning|uppspel|speluppbyggnad|kombination/.test(text)) {
accent = "#16a34a";
badge = "PASSNING & SPEL";
sceneSvg = `
    <circle cx="66" cy="84" r="5" fill="#fde047"/>
    <circle cx="145" cy="42" r="5" fill="#fde047"/>
    <circle cx="226" cy="76" r="5" fill="#38bdf8"/>
    <line x1="71" y1="81" x2="140" y2="45" stroke="#ffffff" stroke-width="1.6"/>
    <line x1="149" y1="45" x2="221" y2="73" stroke="#fde047" stroke-width="1.6" stroke-dasharray="4 2"/>
    <polygon points="221,73 213,73 217,67" fill="#fde047"/>
    <text x="24" y="108" fill="rgba(255,255,255,0.9)" font-size="8.5" font-weight="600" font-family="system-ui, sans-serif">Spelbarhet, tajming och passning i rätt yta</text>`;
    } else if (/skott|avslut|målgör|nick|volley|inlägg/.test(text)) {
accent = "#dc2626";
badge = "AVSLUT MOT MÅL";
sceneSvg = `
    <rect x="212" y="26" width="68" height="72" fill="rgba(255,255,255,0.08)" stroke="#ffffff" stroke-width="1.5"/>
    <rect x="275" y="49" width="6" height="26" fill="#fde047"/>
    <circle cx="125" cy="82" r="5" fill="#ffffff"/>
    <circle cx="182" cy="44" r="5" fill="#fde047"/>
    <line x1="130" y1="79" x2="177" y2="47" stroke="#ffffff" stroke-width="1.4" stroke-dasharray="3 2"/>
    <line x1="187" y1="46" x2="273" y2="62" stroke="#fde047" stroke-width="2"/>
    <text x="24" y="108" fill="rgba(255,255,255,0.9)" font-size="8.5" font-weight="600" font-family="system-ui, sans-serif">Inspel/löpning och distinkt avslut mot mål</text>`;
    } else if (/målvakt|räddning|boxning/.test(text)) {
accent = "#ca8a04";
badge = "MÅLVAKTSTRÄNING";
sceneSvg = `
    <rect x="212" y="26" width="68" height="72" fill="rgba(250,204,21,0.12)" stroke="#fde047" stroke-width="1.5"/>
    <rect x="275" y="49" width="6" height="26" fill="#fde047"/>
    <circle cx="264" cy="62" r="5.5" fill="#fde047"/>
    <circle cx="145" cy="45" r="4.5" fill="#ffffff"/>
    <circle cx="145" cy="79" r="4.5" fill="#ffffff"/>
    <line x1="150" y1="47" x2="258" y2="61" stroke="#fde047" stroke-width="1.5" stroke-dasharray="4 2"/>
    <text x="24" y="108" fill="rgba(255,255,255,0.9)" font-size="8.5" font-weight="600" font-family="system-ui, sans-serif">Målvaktsplacering, fotarbete och räddning/utspel</text>`;
    } else if (/press|försvar|markering|omställning|taktik/.test(text)) {
accent = "#2563eb";
badge = "PRESS & TAKTIK";
sceneSvg = `
    <circle cx="165" cy="40" r="4.5" fill="#60a5fa"/>
    <circle cx="165" cy="62" r="4.5" fill="#60a5fa"/>
    <circle cx="165" cy="84" r="4.5" fill="#60a5fa"/>
    <circle cx="122" cy="62" r="4.5" fill="#fde047"/>
    <line x1="160" y1="62" x2="127" y2="62" stroke="#93c5fd" stroke-width="1.6" stroke-dasharray="3 2"/>
    <text x="24" y="108" fill="rgba(255,255,255,0.9)" font-size="8.5" font-weight="600" font-family="system-ui, sans-serif">Samlat pressavstånd, styrning och omställning</text>`;
    } else {
accent = "#d97706";
badge = (cat || "RÖRELSE").toUpperCase();
sceneSvg = `
    <polyline points="52,86 102,38 152,86 202,38 248,62" fill="none" stroke="#fde047" stroke-width="1.8" stroke-dasharray="4 2"/>
    <circle cx="52" cy="86" r="4" fill="#ffffff"/>
    <circle cx="102" cy="38" r="4" fill="#fde047"/>
    <circle cx="152" cy="86" r="4" fill="#fde047"/>
    <circle cx="202" cy="38" r="4" fill="#fde047"/>
    <text x="24" y="108" fill="rgba(255,255,255,0.9)" font-size="8.5" font-weight="600" font-family="system-ui, sans-serif">${name.slice(0, 58)}</text>`;
    }

    const shortTitle = name.length > 34 ? name.slice(0, 33) + "…" : name;

    return `
    <div style="margin:0.55rem 0 0.65rem; border-radius:10px; overflow:hidden; border:1px solid #cbd5e1; background:#14532d;">
<svg viewBox="0 0 300 120" width="100%" height="114" style="display:block;" role="img" aria-label="${name}">
    <rect x="0" y="0" width="300" height="120" fill="#15803d"/>
    <rect x="12" y="10" width="276" height="104" rx="4" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="1.3"/>
    ${sceneSvg}
    <rect x="18" y="14" width="198" height="18" rx="4" fill="rgba(15,23,42,0.78)"/>
    <text x="24" y="26" fill="#ffffff" font-size="8.8" font-weight="700" font-family="system-ui, sans-serif">${shortTitle}</text>
    <rect x="220" y="14" width="62" height="18" rx="4" fill="${accent}"/>
    <text x="251" y="26" text-anchor="middle" fill="#ffffff" font-size="8" font-weight="700" font-family="system-ui, sans-serif">${badge.slice(0, 12)}</text>
</svg>
    </div>`;
}

function renderExerciseDescHtml(descText) {
    const raw = String(descText || "").trim();
    if (!raw) return "";
    const match = raw.match(/^Syfte:\s*(.+?)(?:\s+(?=[A-ZÅÄÖ0-9][^:]{0,35}(?:\s*–|\s*:)|1v1|2v1|3v1|4v1|4v2|5v2|Rondo|Coaching:)|$)/i);
    if (match) {
const purpose = match[1].trim();
const rest = raw.slice(match[0].length).trim();
return `
    <div style="background:#f0fdf4; border-left:3px solid #16a34a; padding:0.45rem 0.65rem; border-radius:6px; margin:0.45rem 0;">
        <div style="font-size:0.84rem; font-weight:700; color:#166534;">Syfte: ${purpose}</div>
    </div>
    ${rest ? `<p style="margin:0.35rem 0 0; line-height:1.45; white-space:pre-line;">${rest}</p>` : ""}`;
    }
    return `<p style="margin:0.35rem 0 0; line-height:1.45; white-space:pre-line;">${raw}</p>`;
}

function renderExercises() {
    const list = document.getElementById('exercise-list');
    const counter = document.getElementById('exercise-counter');
    if (!list) return;

    const selectedCategories = [...document.querySelectorAll('#exercises .ex-cat-chk:checked')]
        .map(el => el.value);
    const selectedFocuses = [...document.querySelectorAll('#exercises .ex-focus-chk:checked')]
        .map(el => el.value);

    const all = getAllExercises();
    const visible = all.filter(ex => {
        const focus = String(ex.focus || '').trim();
        const exCats = getExerciseCategories(ex);
        const matchCat = selectedCategories.length === 0 || selectedCategories.some(cat => exCats.includes(cat));
        const matchFocus = selectedFocuses.length === 0 || selectedFocuses.includes(focus);
        return matchCat && matchFocus;
    });

    list.innerHTML = visible.map(ex => {
        const hasValidUrl = ex.sourceUrl && ex.sourceUrl !== '#' && ex.sourceUrl.trim() !== '';
        const isCoachTruly = hasValidUrl && ex.sourceUrl.toLowerCase().includes('coachtruly');
        const linkText = isCoachTruly ? 'Öppna i CoachTruly ↗' : 'Visa övning ↗';
        const linkHtml = hasValidUrl
            ? `<a href="${ex.sourceUrl}" target="_blank" rel="noopener noreferrer">${linkText}</a>`
            : `<span style="color:#6c757d; font-style:italic;">Ingen extern länk tillgänglig</span>`;

        const points = Array.isArray(ex.coachingPoints)
            ? ex.coachingPoints
            : (typeof ex.coachingPoints === 'string' && ex.coachingPoints.trim()
                ? ex.coachingPoints.split('|').map(s => s.trim()).filter(Boolean)
                : []);

        const imageHtml = ex.imageUrl
            ? `<div style="margin:0.5rem 0;">
                   <img src="${ex.imageUrl}" alt="${ex.name}" loading="lazy" onerror="this.parentElement.style.display='none'" style="max-width:100%; max-height:260px; border-radius:6px; border:1px solid #dee2e6; object-fit:contain; background:#f8f9fa;">
               </div>`
            : '';

        
const setupHtml = ex.setup
            ? `<p style="margin-top:0.25rem; white-space:pre-line;"><strong>Upplägg:</strong> ${ex.setup}</p>`
            : '';

        const pointsHtml = points.length > 0
            ? `<ul style="margin:0.35rem 0 0.45rem 1.15rem; font-size:0.8rem; color:#334155;">
                   ${points.map(pt => `<li>${pt}</li>`).join('')}
               </ul>`
            : '';

        const metaParts = [
            ex.time ? `${ex.time} min` : '',
            ex.format ? `Format: ${ex.format}` : '',
            ex.minP ? `Min ${ex.minP} spelare` : ''
        ].filter(Boolean);

        const metaHtml = metaParts.length > 0
            ? `<p style="font-size:0.78rem; color:#475569; margin:0.2rem 0 0.35rem;">${metaParts.join(' · ')}</p>`
            : '';

        const customActionsHtml = ex.isCustom
            ? `<div style="display:flex; gap:0.4rem; margin-top:0.45rem;">
                   <button type="button" class="btn btn-secondary" style="width:auto; margin-top:0; padding:0.25rem 0.55rem; font-size:0.75rem;" onclick="editCustomExercise('${ex.id}')">✏️ Redigera</button>
                   <button type="button" class="btn btn-danger" style="padding:0.25rem 0.55rem; font-size:0.75rem;" onclick="removeCustomExercise('${ex.id}')">🗑️ Ta bort</button>
               </div>`
            : '';

        return `
            <div class="exercise-item">
                <h4>${ex.name} ${ex.isCustom ? '<span style="font-size:0.7rem; background:#e0f2fe; color:#0369a1; padding:0.1rem 0.35rem; border-radius:4px;">Egen</span>' : ''}</h4>
                <p><strong>Kategori:</strong> ${ex.category} | <strong>Fokus:</strong> ${ex.focus}</p>
                ${metaHtml}
                ${imageHtml}
                ${setupHtml}
                ${renderExercisePitchSvg(ex)}
                    ${renderExerciseDescHtml(ex.desc)}
                ${pointsHtml}
                <div class="exercise-source">
                    ${linkHtml}
                </div>
                ${customActionsHtml}
            </div>
        `;
    }).join('');

    if (counter) {
        counter.textContent = `Visar ${visible.length} av ${all.length} övningar`;
    }
}

function renderExerciseFilters() {
    const catContainers = document.querySelectorAll('#exercises .exercise-category-filter-container');
    const focusContainers = document.querySelectorAll('#exercises .exercise-focus-filter-container');

    const allEx = getAllExercises();

    const categories = [...new Set(
        allEx.flatMap(ex => getExerciseCategories(ex))
    )].sort((a, b) => a.localeCompare(b, 'sv'));

    const focuses = [...new Set(
        allEx.map(ex => String(ex.focus || '').trim()).filter(Boolean)
    )].sort((a, b) => a.localeCompare(b, 'sv'));

    catContainers.forEach(container => {
        container.innerHTML = categories.map(cat => `
            <label class="focus-chip" onclick="toggleFilterChip(this)">
                <input type="checkbox" class="ex-cat-chk" value="${cat}">
                <div class="focus-chip-box"></div>
                <span>${cat}</span>
            </label>
        `).join('');
    });

    focusContainers.forEach(container => {
        container.innerHTML = focuses.map(focus => `
            <label class="focus-chip" onclick="toggleFilterChip(this)">
                <input type="checkbox" class="ex-focus-chk" value="${focus}">
                <div class="focus-chip-box"></div>
                <span>${focus}</span>
            </label>
        `).join('');
    });

    renderExercises();
}

window.toggleFilterChip = function(element) {
    const chk = element.querySelector('input');
    if (chk) {
        chk.checked = !chk.checked;
    }
    if (chk && chk.checked) {
        element.classList.add('checked');
    } else {
        element.classList.remove('checked');
    }
    renderExercises();
};

const defaultPlayers = [
    { id: 1, name: "Alexander H", tact: 2, tech: 2, ment: 2, phys: 2, position: "MM", preferredPositions: ["MM"] },
    { id: 3, name: "Andreas T H", tact: 2, tech: 3, ment: 3, phys: 2, position: "MM", preferredPositions: ["MM", "HM"] },
    { id: 4, name: "Arman S", tact: 1, tech: 2, ment: 2, phys: 2, position: "MM", preferredPositions: ["MM"] },
    { id: 5, name: "Artur B C", tact: 2, tech: 2, ment: 3, phys: 2, position: "MM", preferredPositions: ["MM"] },
    { id: 6, name: "Aston H", tact: 1, tech: 1, ment: 1, phys: 1, position: "MM", preferredPositions: ["MM"] },
    { id: 7, name: "Bardia A", tact: 1, tech: 1, ment: 1, phys: 1, position: "MM", preferredPositions: ["MM"] },
    { id: 8, name: "Bertil W", tact: 3, tech: 4, ment: 3, phys: 3, position: "MM", preferredPositions: ["MM", "HY"] },
    { id: 9, name: "Daniel M", tact: 2, tech: 2, ment: 2, phys: 2, position: "MM", preferredPositions: ["MM"] },
    { id: 10, name: "Edward E", tact: 1, tech: 1, ment: 1, phys: 1, position: "MM", preferredPositions: ["MM"] },
    { id: 11, name: "Elias W", tact: 2, tech: 3, ment: 2, phys: 2, position: "MM", preferredPositions: ["MM"] },
    { id: 12, name: "Elvin G", tact: 3, tech: 4, ment: 3, phys: 3, position: "MM", preferredPositions: ["MM", "Anfallare"] },
    { id: 13, name: "Filip S", tact: 3, tech: 4, ment: 3, phys: 3, position: "MM", preferredPositions: ["MM"] },
    { id: 14, name: "Ivan N", tact: 1, tech: 1, ment: 2, phys: 2, position: "MV", preferredPositions: ["MV"] },
    { id: 15, name: "Jack E", tact: 3, tech: 3, ment: 4, phys: 4, position: "MM", preferredPositions: ["MM"] },
    { id: 16, name: "Josef T", tact: 2, tech: 3, ment: 2, phys: 2, position: "MM", preferredPositions: ["MM"] },
    { id: 17, name: "Leo S", tact: 4, tech: 4, ment: 4, phys: 4, position: "MM", preferredPositions: ["MM", "CB"] },
    { id: 18, name: "Leon A N", tact: 2, tech: 2, ment: 2, phys: 1, position: "MM", preferredPositions: ["MM"] },
    { id: 19, name: "Leon O", tact: 3, tech: 3, ment: 3, phys: 4, position: "MM", preferredPositions: ["MM"] },
    { id: 20, name: "Malte H", tact: 2, tech: 2, ment: 3, phys: 2, position: "MM", preferredPositions: ["MM"] },
    { id: 21, name: "Mateo S A", tact: 2, tech: 3, ment: 3, phys: 2, position: "MM", preferredPositions: ["MM"] },
    { id: 22, name: "Oscar B", tact: 4, tech: 3, ment: 2, phys: 2, position: "MM", preferredPositions: ["MM"] },
    { id: 23, name: "Oscar G-H", tact: 2, tech: 3, ment: 2, phys: 3, position: "MM", preferredPositions: ["MM"] },
    { id: 24, name: "Otto L", tact: 2, tech: 2, ment: 2, phys: 3, position: "MM", preferredPositions: ["MM"] },
    { id: 25, name: "Petrit A", tact: 1, tech: 2, ment: 2, phys: 2, position: "MM", preferredPositions: ["MM"] },
    { id: 26, name: "Rickard J", tact: 1, tech: 1, ment: 2, phys: 1, position: "MM", preferredPositions: ["MM"] },
    { id: 27, name: "Sam M", tact: 4, tech: 4, ment: 3, phys: 4, position: "MM", preferredPositions: ["MM", "Anfallare"] },
    { id: 28, name: "Sigge H", tact: 3, tech: 4, ment: 3, phys: 4, position: "MM", preferredPositions: ["MM"] },
    { id: 29, name: "Simon S", tact: 3, tech: 3, ment: 2, phys: 2, position: "MM", preferredPositions: ["MM"] },
    { id: 30, name: "Walter B A", tact: 2, tech: 2, ment: 3, phys: 3, position: "MM", preferredPositions: ["MM"] },
    { id: 31, name: "Victor A Ljungman", tact: 4, tech: 4, ment: 3, phys: 4, position: "MM", preferredPositions: ["MM"] },
    { id: 32, name: "Victor O D", tact: 3, tech: 4, ment: 2, phys: 4, position: "MM", preferredPositions: ["MM"] },
    { id: 33, name: "Widar H", tact: 4, tech: 4, ment: 3, phys: 4, position: "MM", preferredPositions: ["MM"] },
    { id: 34, name: "William O", tact: 3, tech: 4, ment: 3, phys: 4, position: "MM", preferredPositions: ["MM"] },
    { id: 35, name: "Vilmer E", tact: 3, tech: 3, ment: 4, phys: 3, position: "MM", preferredPositions: ["MM"] },
    { id: 36, name: "Yar A M", tact: 2, tech: 2, ment: 2, phys: 2, position: "MM", preferredPositions: ["MM"] },
    { id: 37, name: "Younes M", tact: 4, tech: 4, ment: 3, phys: 4, position: "MM", preferredPositions: ["MM"] }
];

function loadLocalJson(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
        return fallback;
    }
}

let playersData = loadLocalJson('if_molndal_players_v7', defaultPlayers).map(normalizePlayerScores);
let placedSlots = loadLocalJson('if_molndal_placed_slots_v1', {});
let matchPlacedSlots = loadLocalJson('if_molndal_match_placed_slots_v1', {});
let matchBenchPlayers = loadLocalJson('if_molndal_match_bench_v8', {});
let savedTeamsData = loadLocalJson('if_molndal_saved_teams', {});
let savedMatchTeamsData = loadLocalJson('if_molndal_saved_match_teams', {});
let selectedPlayerIds = [];
let matchSelectedPlayerIds = [];
let currentSortCol = null;
let sortAsc = true;

const allAvailablePositions = ["MV", "VB", "CB", "HB", "VM", "MM", "HM", "VY", "HY", "Anfallare"];

const formationSlots = {
    "7v7-231": [
        { posName: "MV", role: "MV", coord: { x: 50, y: 90 } },
        { posName: "VB", role: "VB", coord: { x: 25, y: 75 } },
        { posName: "HB", role: "HB", coord: { x: 75, y: 75 } },
        { posName: "VM", role: "VM", coord: { x: 20, y: 50 } },
        { posName: "MM", role: "MM", coord: { x: 50, y: 50 } },
        { posName: "HM", role: "HM", coord: { x: 80, y: 50 } },
        { posName: "Anf", role: "Anfallare", coord: { x: 50, y: 20 } }
    ],
    "9v9-332": [
        { posName: "MV", role: "MV", coord: { x: 50, y: 90 } },
        { posName: "VB", role: "VB", coord: { x: 20, y: 75 } },
        { posName: "CB", role: "CB", coord: { x: 50, y: 80 } },
        { posName: "HB", role: "HB", coord: { x: 80, y: 75 } },
        { posName: "VM", role: "VM", coord: { x: 20, y: 50 } },
        { posName: "MM", role: "MM", coord: { x: 50, y: 50 } },
        { posName: "HM", role: "HM", coord: { x: 80, y: 50 } },
        { posName: "VY", role: "VY", coord: { x: 35, y: 25 } },
        { posName: "HY", role: "HY", coord: { x: 65, y: 25 } }
    ],
    "9v9-1323": [
        { posName: "MV", role: "MV", coord: { x: 50, y: 90 } },
        { posName: "VB", role: "VB", coord: { x: 20, y: 75 } },
        { posName: "CB", role: "CB", coord: { x: 50, y: 80 } },
        { posName: "HB", role: "HB", coord: { x: 80, y: 75 } },
        { posName: "MM", role: "MM", coord: { x: 50, y: 55 } },
        { posName: "VM", role: "VM", coord: { x: 25, y: 40 } },
        { posName: "HM", role: "HM", coord: { x: 75, y: 40 } },
        { posName: "VY", role: "VY", coord: { x: 30, y: 20 } },
        { posName: "HY", role: "HY", coord: { x: 70, y: 20 } }
    ],
    "11v11-433": [
        { posName: "MV", role: "MV", coord: { x: 50, y: 90 } },
        { posName: "VB", role: "VB", coord: { x: 15, y: 75 } },
        { posName: "CB1", role: "CB", coord: { x: 38, y: 80 } },
        { posName: "CB2", role: "CB", coord: { x: 62, y: 80 } },
        { posName: "HB", role: "HB", coord: { x: 85, y: 75 } },
        { posName: "MM", role: "MM", coord: { x: 50, y: 55 } },
        { posName: "VM", role: "VM", coord: { x: 30, y: 40 } },
        { posName: "HM", role: "HM", coord: { x: 70, y: 40 } },
        { posName: "VY", role: "VY", coord: { x: 20, y: 20 } },
        { posName: "Anf", role: "Anfallare", coord: { x: 50, y: 15 } },
        { posName: "HY", role: "HY", coord: { x: 80, y: 20 } }
    ],
    "11v11-442": [
        { posName: "MV", role: "MV", coord: { x: 50, y: 90 } },
        { posName: "VB", role: "VB", coord: { x: 15, y: 75 } },
        { posName: "CB1", role: "CB", coord: { x: 38, y: 80 } },
        { posName: "CB2", role: "CB", coord: { x: 62, y: 80 } },
        { posName: "HB", role: "HB", coord: { x: 85, y: 75 } },
        { posName: "VM", role: "VM", coord: { x: 15, y: 50 } },
        { posName: "MM1", role: "MM", coord: { x: 38, y: 50 } },
        { posName: "MM2", role: "MM", coord: { x: 62, y: 50 } },
        { posName: "HM", role: "HM", coord: { x: 85, y: 50 } },
        { posName: "Anf1", role: "Anfallare", coord: { x: 40, y: 20 } },
        { posName: "Anf2", role: "Anfallare", coord: { x: 60, y: 20 } }
    ]
};

document.addEventListener("DOMContentLoaded", function() {
    firebase.auth().onAuthStateChanged(function(user) {
        const loginOverlay = document.getElementById('login-overlay');
        const userEmailBadge = document.getElementById('header-user-email');
        if (user) {
            loginOverlay.style.display = 'none';
            if (userEmailBadge && user.email) {
                userEmailBadge.textContent = user.email;
            }
            initializeAppUI();
            subscribeToTeamCloud();
        } else {
            if (cloudUnsubscribe) {
                cloudUnsubscribe();
                cloudUnsubscribe = null;
            }
            loginOverlay.style.display = 'flex';
        }
    });
});

window.handleLogin = function() {
    const email = document.getElementById('login-email').value.trim();
    const pass = document.getElementById('login-password').value;
    const errBox = document.getElementById('login-error');

    if (!email || !pass) {
        errBox.innerText = "Fyll i både e-post och lösenord.";
        errBox.style.display = 'block';
        return;
    }

    firebase.auth().signInWithEmailAndPassword(email, pass)
        .catch(() => {
            errBox.innerText = "Felaktig e-post eller lösenord.";
            errBox.style.display = 'block';
        });
};

window.handleLogout = function() {
    firebase.auth().signOut();
};

function initializeAppUI() {
    renderExerciseFilters();
    renderPlayerRows();
    renderMatrixTable();
    renderTacticsUI();
    renderMatchUI();
    updateSavedTeamsDropdown();
    updateMatchSavedTeamsDropdown();
    renderWorkoutAttendance();
    setGroupCount(3);
    setWorkoutMode('balanced');
    setWorkoutCriterion(selectedWorkoutCriterion);
    setWorkoutStrength(selectedWorkoutStrength);
    setMatchTeamCount(2);
    setMatchMode('balanced');
    setMatchCriterion(selectedMatchCriterion);
    setMatchStrength(selectedMatchStrength);
    renderSavedWorkoutsList();
}

function writeLocalCache() {
    localStorage.setItem('if_molndal_players_v7', JSON.stringify(playersData));
    localStorage.setItem('if_molndal_placed_slots_v1', JSON.stringify(placedSlots));
    localStorage.setItem('if_molndal_match_placed_slots_v1', JSON.stringify(matchPlacedSlots));
    localStorage.setItem('if_molndal_match_bench_v8', JSON.stringify(matchBenchPlayers));
    localStorage.setItem('if_molndal_saved_teams', JSON.stringify(savedTeamsData));
    localStorage.setItem('if_molndal_saved_match_teams', JSON.stringify(savedMatchTeamsData));
    localStorage.setItem('if_molndal_custom_exercises_v1', JSON.stringify(customExercisesData));
    localStorage.setItem('if_molndal_saved_workouts_v1', JSON.stringify(savedWorkoutsData));
}

function syncAllToCloud() {
    writeLocalCache();
    const user = firebase.auth().currentUser;
    if (!user) return;

    isSavingToCloud = true;
    CLOUD_TEAM_DOC.set({
        playersData: playersData,
        placedSlots: placedSlots,
        matchPlacedSlots: matchPlacedSlots,
        matchBenchPlayers: matchBenchPlayers,
        savedTeamsData: savedTeamsData,
        savedMatchTeamsData: savedMatchTeamsData,
        customExercisesData: customExercisesData,
        savedWorkoutsData: savedWorkoutsData,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedBy: user.email || 'okänd'
    }, { merge: true })
    .catch(err => {
        console.warn("Kunde inte synka till Firestore:", err);
    })
    .finally(() => {
        setTimeout(() => { isSavingToCloud = false; }, 250);
    });
}

function subscribeToTeamCloud() {
    if (cloudUnsubscribe) cloudUnsubscribe();

    cloudUnsubscribe = CLOUD_TEAM_DOC.onSnapshot((doc) => {
        if (isSavingToCloud) return;

        if (!doc.exists) {
            syncAllToCloud();
            return;
        }

        const data = doc.data() || {};
        if (Array.isArray(data.playersData)) playersData = data.playersData.map(normalizePlayerScores);
        if (data.placedSlots && typeof data.placedSlots === 'object') placedSlots = data.placedSlots;
        if (data.matchPlacedSlots && typeof data.matchPlacedSlots === 'object') matchPlacedSlots = data.matchPlacedSlots;
        if (data.matchBenchPlayers && typeof data.matchBenchPlayers === 'object') matchBenchPlayers = data.matchBenchPlayers;
        if (data.savedTeamsData && typeof data.savedTeamsData === 'object') savedTeamsData = data.savedTeamsData;
        if (data.savedMatchTeamsData && typeof data.savedMatchTeamsData === 'object') savedMatchTeamsData = data.savedMatchTeamsData;
        if (Array.isArray(data.customExercisesData)) customExercisesData = data.customExercisesData;

        const cloudWorkouts = Array.isArray(data.savedWorkoutsData) ? data.savedWorkoutsData : [];
        const localWorkouts = Array.isArray(savedWorkoutsData) ? savedWorkoutsData : [];
        const mergedMap = new Map();
        [...cloudWorkouts, ...localWorkouts].forEach(w => {
            if (w && w.id) mergedMap.set(w.id, w);
        });
        savedWorkoutsData = Array.from(mergedMap.values()).sort((a, b) =>
            String(b.date || "").localeCompare(String(a.date || ""))
        );

        if (localWorkouts.length > cloudWorkouts.length) {
            syncAllToCloud();
        }

        writeLocalCache();
        renderPlayerRows();
        renderMatrixTable();
        renderTacticsUI();
        renderMatchUI();
        updateSavedTeamsDropdown();
        updateMatchSavedTeamsDropdown();
        renderWorkoutAttendance();
        renderExerciseFilters();
        renderSavedWorkoutsList();
    }, (err) => {
        console.warn("Realtidssynk pausad/fel:", err);
    });
}

window.toggleNavDropdown = function(event) {
    if (event) event.stopPropagation();
    const menu = document.getElementById('navDropdownMenu');
    const btn = document.getElementById('navDropdownBtn');
    if (!menu || !btn) return;
    const isOpen = menu.classList.toggle('open');
    btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
};

window.closeNavDropdown = function() {
    const menu = document.getElementById('navDropdownMenu');
    const btn = document.getElementById('navDropdownBtn');
    if (menu) menu.classList.remove('open');
    if (btn) btn.setAttribute('aria-expanded', 'false');
};

document.addEventListener('click', function(event) {
    const wrapper = document.getElementById('navDropdownWrapper');
    if (wrapper && !wrapper.contains(event.target)) {
        closeNavDropdown();
    }
});

window.selectNavTab = function(tabId, label, itemEl) {
    switchTab(tabId, itemEl);
    closeNavDropdown();
};

window.switchTab = function(tabId, btn) {
    const restrictedTabs = ['levels', 'match', 'tactics', 'squad'];
    if (restrictedTabs.includes(tabId)) {
        const currentUser = firebase.auth().currentUser;
        if (!checkIfAdmin(currentUser)) {
            alert("Denna flik är låst och endast tillgänglig för behöriga tränare/ledare.");
            return;
        }
    }

    document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));

    const target = document.getElementById(tabId);
    if (target) target.classList.add('active');

    const activeItem = btn || document.querySelector(`.nav-item[data-tab="${tabId}"]`);
    if (activeItem) activeItem.classList.add('active');

    const titleEl = document.getElementById('navCurrentTitle');
    const labelText = (activeItem && activeItem.getAttribute('data-label')) ||
        (tabId === 'generator' ? '⏱️ Träning' :
         tabId === 'exercises' ? '📚 Övningar' :
         tabId === 'match' ? '⚽ Lag/Match' :
         tabId === 'tactics' ? '📋 Taktik' :
         tabId === 'squad' ? '👥 Trupp' :
         tabId === 'levels' ? '📊 Nivåer' :
         tabId === 'archive' ? '🗂️ Träningsarkiv' : '⏱️ Träning');

    if (titleEl) titleEl.textContent = labelText;
    window.scrollTo(0, 0);
};

function savePlayersToStorage() {
    syncAllToCloud();
}

function savePlacedSlotsToStorage() {
    syncAllToCloud();
}

function saveMatchPlacedSlotsToStorage() {
    syncAllToCloud();
}

function getPlayerLevel(p) {
    const norm = normalizePlayerScores(p);
    return ((norm.tact + norm.tech + norm.ment + norm.phys) / 4).toFixed(1);
}

function getRoundedLevelInt(val) {
    return getRatingTier(val);
}

const AI_ENDPOINT = "https://if-molndal-p15.briola1980.workers.dev/api/ai";

const aiState = {
    training_groups: { proposal: null, loading: false },
    match_teams: { proposal: null, loading: false },
    workout_plan: { proposal: null, loading: false }
};

async function askTeamAI({ mode, players, format = "7v7", count = 2, balanceType = "balanced", criterion = "weighted", criterionStrength = 65, instruction = "", locked = [] }) {
    const user = firebase.auth().currentUser;
    if (!user) {
        throw new Error("Du måste vara inloggad som ledare för att använda AI-funktionen.");
    }
    if (!players || players.length < 2) {
        throw new Error("Välj minst 2 spelare först.");
    }

    const token = await user.getIdToken();
    const critLabel = criterionLabels[criterion] || criterion;
    const combinedInstruction = `${instruction.trim()} [Styrning: ${critLabel}, Dragkraft: ${criterionStrength}%]`.trim();

    const payload = {
        mode,
        format,
        count,
        balanceType,
        criterion,
        criterionStrength,
        instruction: combinedInstruction,
        locked,
        currentProposal: aiState[mode]?.proposal || null,
        players: players.map(rawP => {
            const p = normalizePlayerScores(rawP);
            return {
                id: p.id,
                name: p.name,
                avgLevel: parseFloat(getPlayerLevel(p)),
                weightedIndex: getPlayerWeightedIndex(p),
                tact: p.tact,
                tech: p.tech,
                ment: p.ment,
                phys: p.phys,
                preferredPositions: p.preferredPositions || (p.position ? [p.position] : [])
            };
        })
    };

    let res;
    try {
        res = await fetch(AI_ENDPOINT, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${token}`
            },
            body: JSON.stringify(payload)
        });
    } catch (netErr) {
        throw new Error("Kunde inte nå AI-tjänsten (Load failed / nätverksfel). Kontrollera internet, adblocker/VPN eller Cloudflare Worker.");
    }

    const rawText = await res.text();
    let data = null;
    try {
        data = rawText ? JSON.parse(rawText) : {};
    } catch (parseErr) {
        throw new Error(`Oväntat svar från servern (HTTP ${res.status}): ${rawText.slice(0, 120)}`);
    }

    if (!res.ok || data.error) {
        throw new Error(data.error || `AI-anropet misslyckades (HTTP ${res.status}).`);
    }

    aiState[mode].proposal = data;
    return data;
}

function getSelectedTrainingPlayers() {
    const allPlayers = Array.isArray(playersData) ? playersData : [];
    const checkedBoxes = Array.from(document.querySelectorAll('.workout-att-chk:checked'));
    if (checkedBoxes.length > 0 && allPlayers.length > 0) {
        const checkedIds = checkedBoxes
            .map(cb => parseInt(cb.getAttribute('data-player-id'), 10))
            .filter(id => !Number.isNaN(id));
        const matched = allPlayers.filter(p => checkedIds.includes(p.id));
        if (matched.length >= 2) return matched;
    }
    return allPlayers;
}

function getSelectedMatchParticipants() {
    const allPlayers = Array.isArray(playersData) ? playersData : [];
    const checkedBoxes = Array.from(document.querySelectorAll('.match-part-chk:checked'));
    if (checkedBoxes.length > 0) {
        const checkedIds = checkedBoxes
            .map(cb => parseInt(cb.getAttribute('data-player-id'), 10))
            .filter(id => !Number.isNaN(id));
        return allPlayers.filter(p => checkedIds.includes(p.id));
    }
    return [];
}

function resolvePlayerRef(item) {
    const allPlayers = Array.isArray(playersData) ? playersData : [];
    const byId = new Map(allPlayers.map(p => [String(p.id), p]));
    const byName = new Map(allPlayers.map(p => [String(p.name || "").trim().toLowerCase(), p]));

    if (item && typeof item === "object") {
        const foundById = item.playerId != null ? byId.get(String(item.playerId)) : (item.id != null ? byId.get(String(item.id)) : null);
        const foundByName = item.name ? byName.get(String(item.name).trim().toLowerCase()) : null;
        const match = foundById || foundByName;
        if (match) {
            const norm = normalizePlayerScores(match);
            return {
                ...norm,
                id: match.id,
                name: item.name || match.name,
                level: parseFloat(getPlayerLevel(norm)),
                positionSlot: item.position || item.role || item.pos || null
            };
        }
        return {
            id: item.id || item.playerId || null,
            name: item.name || "Okänd spelare",
            level: normalizeRating(item.level ?? item.avgLevel, 2.5),
            preferredPositions: item.preferredPositions || ["MM"],
            positionSlot: item.position || item.role || item.pos || null
        };
    }

    const nameStr = String(item || "").trim();
    const match = byName.get(nameStr.toLowerCase());
    if (match) {
        const norm = normalizePlayerScores(match);
        return { ...norm, level: parseFloat(getPlayerLevel(norm)), preferredPositions: match.preferredPositions || [match.position || "MM"], positionSlot: null };
    }
    return { id: null, name: nameStr, level: 2.5, preferredPositions: ["MM"], positionSlot: null };
}

function buildTeamWithFormation(members, formationKey) {
    const slotsTemplate = formationSlots[formationKey] || formationSlots["7v7-231"];
    const slots = slotsTemplate.map((s, idx) => ({
        slotKey: `match_slot_${idx}`,
        posName: s.posName,
        role: s.role,
        coord: s.coord,
        playerId: null,
        player: null
    }));

    const remaining = [...members];

    remaining.forEach((p, i) => {
        if (!p) return;
        const explicitPos = String(p.positionSlot || "").trim().toLowerCase();
        if (!explicitPos) return;
        const slot = slots.find(s => !s.playerId && (s.posName.toLowerCase() === explicitPos || s.role.toLowerCase() === explicitPos));
        if (slot && p.id != null) {
            slot.playerId = p.id;
            slot.player = p;
            remaining[i] = null;
        }
    });

    remaining.forEach((p, i) => {
        if (!p || p.id == null) return;
        const prefs = p.preferredPositions || (p.position ? [p.position] : ["MM"]);
        for (const pref of prefs) {
            const pLower = String(pref || "").trim().toLowerCase();
            const slot = slots.find(s => !s.playerId && (s.role.toLowerCase() === pLower || s.posName.toLowerCase() === pLower));
            if (slot) {
                slot.playerId = p.id;
                slot.player = p;
                remaining[i] = null;
                break;
            }
        }
    });

    remaining.forEach((p, i) => {
        if (!p || p.id == null) return;
        const slot = slots.find(s => !s.playerId);
        if (slot) {
            slot.playerId = p.id;
            slot.player = p;
            remaining[i] = null;
        }
    });

    const bench = remaining.filter(Boolean);
    const allPlayersList = members.filter(Boolean);
    const levels = allPlayersList.map(m => Number(m.level ?? getPlayerLevel(m))).filter(n => !Number.isNaN(n) && n > 0);
    const avgLevel = levels.length ? (levels.reduce((a, b) => a + b, 0) / levels.length) : 0;

    return {
        slots,
        bench,
        players: allPlayersList,
        avgLevel
    };
}

function renderMatchTeamsCards(teams, modeLabel, formationKey, reasoning = "") {
    const resultBox = document.getElementById("match-teams-result");
    const contentBox = document.getElementById("match-teams-content");
    const reasoningEl = document.getElementById("ai-match-reasoning");
    const resetBtn = document.getElementById("ai-match-reset-btn");

    if (reasoningEl) {
        if (reasoning) {
            reasoningEl.style.display = "block";
            reasoningEl.innerHTML = `<strong>AI:s motivering:</strong> ${reasoning}`;
        } else {
            reasoningEl.style.display = "none";
            reasoningEl.innerHTML = "";
        }
    }

    if (resetBtn) {
        resetBtn.style.display = aiState.match_teams.proposal ? "inline-block" : "none";
    }

    if (!resultBox || !contentBox) return;

    currentMatchProposals = teams;
    const totalPlayers = teams.reduce((sum, t) => sum + t.players.length, 0);

    const headerHtml = `<h4>Lagförslag (${totalPlayers} deltagare · ${formationKey} · ${modeLabel}):</h4><hr style="margin:0.3rem 0">`;

    const cardsHtml = `<div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 0.6rem; margin-top: 0.5rem;">` +
        teams.map((t, idx) => {
            if (t.players.length === 0) return "";
            const avgText = t.avgLevel ? `Snitt: ${Number(t.avgLevel).toFixed(1)}` : "";
            const startersCount = t.slots.filter(s => s.playerId).length;
            const benchCount = t.bench.length;
            const listHtml = t.players.map((p, pIdx) => {
                const prefsText = (p.preferredPositions && p.preferredPositions.length) ? p.preferredPositions.join(", ") : (p.position || "MM");
                return `<li>${pIdx + 1}. <strong>${p.name}</strong> <span style="color:#6c757d; font-size:0.75rem;">(${prefsText})</span></li>`;
            }).join("");

            return `
                <div class="group-card" style="margin-top: 0; margin-bottom: 0; background: #f8fafc; border-color: #cbd5e1;">
                    <h5 style="margin-bottom: 0.3rem; display: flex; justify-content: space-between; align-items: center; gap: 0.4rem;">
                        <span>${t.name || `Lag ${idx + 1}`} <span class="stats-span" style="font-size:0.75rem; font-weight:600; color:#495057;">(${t.players.length} st · ${avgText})</span></span>
                        <button type="button" class="btn btn-success no-print" style="margin-top:0; width:auto; padding:0.25rem 0.55rem; font-size:0.75rem;" onclick="applyGeneratedMatchTeam(${idx})">Visa på plan ➔</button>
                    </h5>
                    <div style="font-size:0.75rem; color:#495057; margin-bottom:0.35rem;">Startelva: ${startersCount} · Ersättare: ${benchCount}</div>
                    <ol style="padding-left: 1.2rem; font-size: 0.85rem; margin-bottom: 0;">${listHtml}</ol>
                </div>
            `;
        }).join("") + `</div>`;

    contentBox.innerHTML = headerHtml + cardsHtml;
    resultBox.style.display = "block";
}

window.generateMatchTeams = function() {
    const participants = getSelectedMatchParticipants();
    if (participants.length === 0) {
        alert("Markera minst en deltagande spelare för match eller cup.");
        return;
    }

    const formationKey = document.getElementById("match-formation-select")?.value || "7v7-231";
    const count = selectedMatchTeamCount || 2;
    const mode = selectedMatchMode || "balanced";
    const criterion = selectedMatchCriterion;
    const strength = selectedMatchStrength;

    const mapped = participants.map(p => {
        const norm = normalizePlayerScores(p);
        return {
            ...norm,
            level: parseFloat(getPlayerLevel(norm)),
            preferredPositions: p.preferredPositions || [p.position || "MM"]
        };
    });

    const buckets = distributeWithCriterionAndRoles(mapped, count, mode, criterion, strength);

    const teams = buckets.map((groupPlayers, idx) => {
        const built = buildTeamWithFormation(groupPlayers, formationKey);
        return {
            name: count === 1 ? "Matchtrupp" : `Lag ${idx + 1}`,
            ...built
        };
    });

    const critName = criterionLabels[criterion] || 'Viktat helhetsindex';
    const modeLabel = `${mode === "stratified" ? "Samma nivå" : "Blandade nivåer"} · ${critName} ${strength}%`;
    renderMatchTeamsCards(teams, modeLabel, formationKey, "");
};

window.applyGeneratedMatchTeam = function(teamIndex) {
    const team = currentMatchProposals[teamIndex];
    if (!team) return;

    const newSlots = {};
    team.slots.forEach(s => {
        newSlots[s.slotKey] = {
            posName: s.posName,
            role: s.role,
            coord: s.coord,
            playerId: s.playerId || null
        };
    });

    const newBench = {};
    team.bench.forEach(p => {
        if (p && p.id != null) newBench[p.id] = true;
    });

    matchPlacedSlots = newSlots;
    matchBenchPlayers = newBench;
    matchSelectedPlayerIds = [];
    saveMatchPlacedSlotsToStorage();
    renderMatchUI();
};

window.handleMatchAIAsk = async function() {
    const promptEl = document.getElementById("ai-match-prompt");
    const statusEl = document.getElementById("ai-match-status");
    const askBtn = document.getElementById("ai-match-ask-btn");
    const formationKey = document.getElementById("match-formation-select")?.value || "7v7-231";
    const format = formationKey.split("-")[0] || "7v7";
    const count = selectedMatchTeamCount || 2;
    const balanceType = selectedMatchMode === "stratified" ? "stratified" : "balanced";
    const instruction = promptEl?.value || "";
    const participants = getSelectedMatchParticipants();

    try {
        if (participants.length < 2) {
            throw new Error("Markera minst 2 deltagare först.");
        }
        if (askBtn) askBtn.disabled = true;
        aiState.match_teams.loading = true;
        if (statusEl) statusEl.textContent = "Frågar AI om match-/cuplag...";

        const proposal = await askTeamAI({
            mode: "match_teams",
            format,
            count,
            balanceType,
            criterion: selectedMatchCriterion,
            criterionStrength: selectedMatchStrength,
            instruction: `${instruction} (Formation: ${formationKey})`.trim(),
            players: participants
        });

        const rawList = Array.isArray(proposal?.teams)
            ? proposal.teams
            : Array.isArray(proposal?.groups)
                ? proposal.groups
                : [];

        const teams = rawList.map((t, idx) => {
            const rawStar = Array.isArray(t.starters) ? t.starters : [];
            const rawBench = Array.isArray(t.bench) ? t.bench : [];
            const rawPlayers = Array.isArray(t.players) ? t.players : Array.isArray(t.members) ? t.members : [];
            const combined = [...rawStar, ...rawBench, ...rawPlayers].map(resolvePlayerRef).filter(m => m && m.name);
            const built = buildTeamWithFormation(combined, formationKey);
            return {
                name: t.name || `Lag ${idx + 1}`,
                ...built,
                avgLevel: typeof t.avgLevel === "number" ? t.avgLevel : built.avgLevel
            };
        });

        const modeLabel = balanceType === "stratified" ? "Samma nivå (AI)" : "Blandade nivåer (AI)";
        renderMatchTeamsCards(teams, modeLabel, formationKey, proposal.reasoning || "");

        if (teams.length > 0) {
            applyGeneratedMatchTeam(0);
        }

        if (statusEl) statusEl.textContent = "Förslag klart – skriv en ny instruktion i rutan och klicka Fråga AI för att bolla vidare.";
        if (promptEl) promptEl.value = "";
    } catch (err) {
        if (statusEl) statusEl.textContent = `Fel: ${err.message}`;
    } finally {
        aiState.match_teams.loading = false;
        if (askBtn) askBtn.disabled = false;
    }
};

window.resetMatchAI = function() {
    aiState.match_teams.proposal = null;
    const statusEl = document.getElementById("ai-match-status");
    const promptEl = document.getElementById("ai-match-prompt");
    const reasoningEl = document.getElementById("ai-match-reasoning");
    const resetBtn = document.getElementById("ai-match-reset-btn");
    if (statusEl) statusEl.textContent = "AI-bollplanket är rensat.";
    if (promptEl) promptEl.value = "";
    if (reasoningEl) { reasoningEl.style.display = "none"; reasoningEl.innerHTML = ""; }
    if (resetBtn) resetBtn.style.display = "none";
};

function normalizeAIProposalToWorkoutGroups(proposal, groupCount, mode) {
    const rawList = Array.isArray(proposal?.teams)
        ? proposal.teams
        : Array.isArray(proposal?.groups)
            ? proposal.groups
            : Array.isArray(proposal)
                ? proposal
                : [];

    const resolvedGroups = rawList.map((t, idx) => {
        const rawMembers = []
            .concat(Array.isArray(t.starters) ? t.starters : [])
            .concat(Array.isArray(t.bench) ? t.bench : [])
            .concat(Array.isArray(t.players) ? t.players : [])
            .concat(Array.isArray(t.members) ? t.members : []);

        const members = rawMembers
            .map(item => resolvePlayerRef(item))
            .filter(m => m && m.name);

        const levels = members.map(m => Number(m.level ?? getPlayerLevel(m))).filter(n => !Number.isNaN(n) && n > 0);
        const computedAvg = levels.length ? (levels.reduce((a, b) => a + b, 0) / levels.length) : 0;
        const avgLevel = typeof t.avgLevel === "number" ? t.avgLevel : (parseFloat(t.avgLevel) || computedAvg);

        return {
            name: t.name || `Grupp ${idx + 1}`,
            avgLevel,
            players: members
        };
    });

    const totalPlayers = resolvedGroups.reduce((sum, g) => sum + g.players.length, 0);
    const modeLabel = mode === "stratified" ? "Samma nivå (AI)" : "Blandade nivåer (AI)";

    return {
        groups: resolvedGroups,
        groupCount: resolvedGroups.length || groupCount,
        totalPlayers,
        modeLabel
    };
}

function renderAIProposalIntoWorkoutGroups(proposal) {
    const reasoningEl = document.getElementById("ai-training-reasoning");
    const resetBtn = document.getElementById("ai-training-reset-btn");
    const resultBox = document.getElementById("workout-groups-result");
    const contentBox = document.getElementById("workout-groups-content");

    if (!proposal) {
        if (reasoningEl) {
            reasoningEl.style.display = "none";
            reasoningEl.innerHTML = "";
        }
        if (resetBtn) resetBtn.style.display = "none";
        return;
    }

    if (resetBtn) resetBtn.style.display = "inline-block";

    if (reasoningEl) {
        if (proposal.reasoning) {
            reasoningEl.style.display = "block";
            reasoningEl.innerHTML = `<strong>AI:s motivering:</strong> ${proposal.reasoning}`;
        } else {
            reasoningEl.style.display = "none";
        }
    }

    const currentCount = typeof selectedGroupCount !== "undefined" ? selectedGroupCount : 3;
    const currentMode = typeof selectedWorkoutMode !== "undefined" ? selectedWorkoutMode : "balanced";
    const normalized = normalizeAIProposalToWorkoutGroups(proposal, currentCount, currentMode);

    const rawFallbackList = Array.isArray(proposal?.groups)
        ? proposal.groups
        : Array.isArray(proposal?.teams)
            ? proposal.teams
            : [];

    const finalGroups = (normalized.groups && normalized.groups.some(g => g.players.length > 0))
        ? normalized.groups
        : rawFallbackList.map((g, idx) => {
            const rawList = []
                .concat(Array.isArray(g.players) ? g.players : [])
                .concat(Array.isArray(g.starters) ? g.starters : [])
                .concat(Array.isArray(g.bench) ? g.bench : []);
            const players = rawList.map(p => {
                if (typeof p === "string") return { name: p, level: 2.5 };
                return {
                    id: p?.id ?? p?.playerId ?? null,
                    name: p?.name || "Okänd spelare",
                    level: normalizeRating(p?.level ?? p?.avgLevel, 2.5)
                };
            });
            return {
                name: g?.name || `Grupp ${idx + 1}`,
                avgLevel: typeof g?.avgLevel === "number" ? g.avgLevel : 0,
                players
            };
        });

    const totalPlayers = finalGroups.reduce((sum, g) => sum + g.players.length, 0);
    const modeLabel = currentMode === "stratified" ? "Samma nivå (AI)" : "Blandade nivåer (AI)";

    if (typeof currentGeneratedGroups !== "undefined") {
        currentGeneratedGroups = finalGroups.map(g => g.players);
    }
    setLastTrainingGroupPlan(currentGeneratedGroups, "ai", proposal.reasoning || "");

    if (!resultBox || !contentBox) return;

    const showStatsCheckbox = document.getElementById("include-group-stats");
    const showStats = showStatsCheckbox ? !!showStatsCheckbox.checked : true;

    const headerHtml = `<h4>Skapade grupper (${totalPlayers} spelare, Läge: ${modeLabel}):</h4><hr style="margin:0.3rem 0">`;

    const cardsHtml = `<div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 0.5rem; margin-top: 0.5rem;">` + finalGroups.map((grp, gIdx) => {
        if (!grp.players || grp.players.length === 0) return "";
        const avgText = grp.avgLevel ? ` (Snitt: ${Number(grp.avgLevel).toFixed(1)})` : "";
        const listHtml = grp.players.map((p, pIdx) => `<li><button type="button" class="group-player-btn" onclick="openGroupPlayerMenu(event, ${gIdx}, ${pIdx})">${p.name}</button></li>`).join("");

        return `
            <div class="group-card" style="margin-top: 0; margin-bottom: 0;">
                <h5 style="margin-bottom: 0.2rem; display: flex; justify-content: space-between; align-items: center;">
                    <span>${grp.name} <span class="stats-span">(${grp.players.length} st${avgText})</span></span>
                    <button class="btn btn-secondary no-print" style="margin-top:0; width:auto; padding:0.2rem 0.5rem; font-size:0.75rem;" onclick="sendGroupToMatch(${gIdx})">Skicka ➔</button>
                </h5>
                <ol style="padding-left: 1.2rem; font-size: 0.85rem; margin-bottom: 0;">${listHtml}</ol>
            </div>
        `;
    }).join("") + `</div>`;

    contentBox.innerHTML = headerHtml + cardsHtml;
    if (!showStats) {
        contentBox.classList.add("hide-stats");
    } else {
        contentBox.classList.remove("hide-stats");
    }
    resultBox.style.display = "block";
}

window.handleTrainingAIAsk = async function() {
    const promptEl = document.getElementById('ai-training-prompt');
    const statusEl = document.getElementById('ai-training-status');
    const askBtn = document.getElementById('ai-training-ask-btn');

    const count = selectedGroupCount || 3;
    const balanceType = selectedWorkoutMode === 'stratified' ? 'stratified' : 'balanced';
    const instruction = promptEl?.value || "";
    const selectedPlayers = getSelectedTrainingPlayers();

    try {
        if (askBtn) askBtn.disabled = true;
        aiState.training_groups.loading = true;
        if (statusEl) statusEl.textContent = "Frågar AI om träningsgrupper...";

        const proposal = await askTeamAI({
            mode: "training_groups",
            format: "training",
            count,
            balanceType,
            criterion: selectedWorkoutCriterion,
            criterionStrength: selectedWorkoutStrength,
            instruction,
            players: selectedPlayers
        });

        renderAIProposalIntoWorkoutGroups(proposal);
        if (statusEl) statusEl.textContent = "Förslag klart – skriv en ny instruktion i rutan och klicka Fråga AI för att bolla vidare.";
        if (promptEl) promptEl.value = "";
    } catch (err) {
        if (statusEl) statusEl.textContent = `Fel: ${err.message}`;
    } finally {
        aiState.training_groups.loading = false;
        if (askBtn) askBtn.disabled = false;
    }
};

function clearGeneratedGroupsAndWorkoutUI() {
    if (typeof currentGeneratedGroups !== "undefined") {
        currentGeneratedGroups = [];
    }
    lastTrainingGroupPlan = null;

    const groupsResult = document.getElementById("workout-groups-result");
    const groupsContent = document.getElementById("workout-groups-content");
    if (groupsContent) {
        groupsContent.innerHTML = "";
        groupsContent.classList.remove("hide-stats");
    }
    if (groupsResult) {
        groupsResult.style.display = "none";
    }

    const workoutResult = document.getElementById("workout-result");
    const workoutContent = document.getElementById("workout-content");
    if (workoutContent) {
        workoutContent.innerHTML = "";
    }
    if (workoutResult) {
        workoutResult.style.display = "none";
    }
}

window.resetTrainingAI = function() {
    aiState.training_groups.proposal = null;
    const statusEl = document.getElementById("ai-training-status");
    const promptEl = document.getElementById("ai-training-prompt");
    if (statusEl) statusEl.textContent = "Grupper, pass och AI-bollplank är rensade.";
    if (promptEl) promptEl.value = "";
    renderAIProposalIntoWorkoutGroups(null);
    clearGeneratedGroupsAndWorkoutUI();
};

window.resetWorkoutAI = function() {
    if (aiState.workout_plan) aiState.workout_plan.proposal = null;
    const statusEl = document.getElementById("ai-workout-status");
    const promptEl = document.getElementById("ai-workout-prompt");
    const reasoningEl = document.getElementById("ai-workout-reasoning");
    const resetBtn = document.getElementById("ai-workout-reset-btn");
    if (statusEl) statusEl.textContent = "Träningspass och AI-förslag är rensade.";
    if (promptEl) promptEl.value = "";
    if (reasoningEl) {
        reasoningEl.style.display = "none";
        reasoningEl.innerHTML = "";
    }
    if (resetBtn) resetBtn.style.display = "none";
    const workoutResult = document.getElementById("workout-result");
    const workoutContent = document.getElementById("workout-content");
    if (workoutContent) workoutContent.innerHTML = "";
    if (workoutResult) workoutResult.style.display = "none";
};

let editingCustomExerciseId = null;

window.editCustomExercise = function(id) {
    const ex = customExercisesData.find(item => item.id === id);
    if (!ex) return;

    editingCustomExerciseId = id;
    document.getElementById('custom-exercise-name').value = ex.name || "";
    document.getElementById('custom-ex-focus').value = ex.focus || "Pass/Tillslag";
    document.getElementById('custom-ex-time').value = ex.time || 15;
    document.getElementById('custom-ex-format').value = ex.format || "7v7";
    document.getElementById('custom-ex-minp').value = ex.minP || 6;
    document.getElementById('custom-ex-desc').value = ex.desc || "";
    document.getElementById('custom-ex-url').value = (ex.sourceUrl && ex.sourceUrl !== "#") ? ex.sourceUrl : "";

    const exCats = getExerciseCategories(ex);
    document.querySelectorAll('#custom-ex-cats .custom-ex-cat-chk').forEach(chk => {
        chk.checked = exCats.includes(chk.value.trim());
    });

    const formEl = document.getElementById('custom-exercise-name');
    if (formEl) {
        formEl.scrollIntoView({ behavior: "smooth", block: "center" });
        formEl.focus();
    }
};

window.saveCustomExercise = function() {
    const name = document.getElementById('custom-exercise-name').value.trim();
    if (!name) { alert("Ange ett namn på övningen."); return; }

    const selectedCats = Array.from(document.querySelectorAll('#custom-ex-cats .custom-ex-cat-chk:checked'))
        .map(chk => chk.value.trim())
        .filter(Boolean);

    const primaryCat = selectedCats[0] || "Teknik";
    const catsToSave = selectedCats.length > 0 ? selectedCats : [primaryCat];

    const newEx = {
        id: editingCustomExerciseId || ('custom_' + Date.now()),
        name: name,
        category: primaryCat,
        categories: catsToSave,
        focus: document.getElementById('custom-ex-focus').value,
        time: parseInt(document.getElementById('custom-ex-time').value) || 15,
        format: document.getElementById('custom-ex-format').value,
        minP: parseInt(document.getElementById('custom-ex-minp').value) || 6,
        desc: document.getElementById('custom-ex-desc').value.trim() || "Egen tillagd övning.",
        sourceUrl: document.getElementById('custom-ex-url').value.trim() || "#",
        isCustom: true
    };

    if (editingCustomExerciseId) {
        const idx = customExercisesData.findIndex(item => item.id === editingCustomExerciseId);
        if (idx > -1) {
            customExercisesData[idx] = newEx;
        } else {
            customExercisesData.push(newEx);
        }
        editingCustomExerciseId = null;
    } else {
        customExercisesData.push(newEx);
    }

    syncAllToCloud();

    document.getElementById('custom-exercise-name').value = "";
    document.getElementById('custom-ex-desc').value = "";
    document.getElementById('custom-ex-url').value = "";
    document.querySelectorAll('#custom-ex-cats .custom-ex-cat-chk').forEach((chk, i) => {
        chk.checked = (i === 0);
    });

    renderExerciseFilters();
    alert(`Övningen "${name}" har sparats i övningsbanken!`);
};

window.removeCustomExercise = function(id) {
    if (confirm("Vill du ta bort denna egna övning?")) {
        customExercisesData = customExercisesData.filter(ex => ex.id !== id);
        syncAllToCloud();
        renderExerciseFilters();
    }
};

function renderPlayerRows() {
    const container = document.getElementById('player-rows');
    if (!container) return;

    const countEl = document.getElementById('squad-player-count');
    if (countEl) {
        countEl.textContent = `(${playersData.length} st registrerade)`;
    }

    container.innerHTML = playersData.map((p) => {
        const norm = normalizePlayerScores(p);
        if (!p.preferredPositions) {
            p.preferredPositions = [p.position || "MM"];
        }

        const chipsHtml = allAvailablePositions.map(pos => `
            <label class="pos-chip ${p.preferredPositions.includes(pos) ? 'checked' : ''}">
                <input
                    type="checkbox"
                    ${p.preferredPositions.includes(pos) ? 'checked' : ''}
                    onchange="updatePlayerPreferredPos(${p.id}, '${pos}', this.checked)"
                >
                <span>${pos}</span>
            </label>
        `).join('');

        return `
            <div class="player-row">
                <div class="player-top-line">
                    <span>
                        <strong>${p.name}</strong>
                        <span style="font-size:0.75rem; color:#6c757d">
                            (Snittnivå: ${getPlayerLevel(norm)} · Vikt: ${getPlayerWeightedIndex(norm).toFixed(2)} · Tak ${formatRating(norm.tact)} / Tek ${formatRating(norm.tech)} / Men ${formatRating(norm.ment)} / Fys ${formatRating(norm.phys)})
                        </span>
                    </span>
                    <button class="btn btn-danger"
                            style="padding:0.2rem 0.5rem; font-size:0.75rem;"
                            onclick="removePlayer(${p.id})">
                        Ta bort
                    </button>
                </div>
                <div style="font-weight:600; font-size:0.75rem; color:#495057;">
                    Föredragna positioner:
                </div>
                <div class="player-pos-checkboxes">${chipsHtml}</div>
            </div>
        `;
    }).join('');
}

window.updatePlayerPreferredPos = function(id, pos, isChecked) {
    const player = playersData.find(p => p.id === id);
    if (!player) return;
    if (!player.preferredPositions) player.preferredPositions = [];

    if (isChecked) {
        if (!player.preferredPositions.includes(pos)) player.preferredPositions.push(pos);
    } else {
        player.preferredPositions = player.preferredPositions.filter(item => item !== pos);
    }
    if (player.preferredPositions.length > 0) {
        player.position = player.preferredPositions[0];
    }
    savePlayersToStorage();
    renderTacticsUI();
    renderMatchUI();
    renderPlayerRows();
};

window.sortMatrix = function(col) {
    if (currentSortCol === col) {
        sortAsc = !sortAsc;
    } else {
        currentSortCol = col;
        sortAsc = true;
    }

    playersData.sort((a, b) => {
        let valA, valB;
        if (col === 'name') {
            valA = a.name.toLowerCase();
            valB = b.name.toLowerCase();
        } else if (col === 'avg') {
            valA = parseFloat(getPlayerLevel(a));
            valB = parseFloat(getPlayerLevel(b));
        } else if (col === 'weighted') {
            valA = getPlayerWeightedIndex(a);
            valB = getPlayerWeightedIndex(b);
        } else {
            valA = normalizeRating(a[col], 2.5);
            valB = normalizeRating(b[col], 2.5);
        }

        if (valA < valB) return sortAsc ? -1 : 1;
        if (valA > valB) return sortAsc ? 1 : -1;
        return 0;
    });

    savePlayersToStorage();
    renderMatrixTable();
    renderPlayerRows();
    renderTacticsUI();
    renderMatchUI();
};

let selectedProfilePlayerId = null;
let profileSearchTerm = "";
let showFullMatrixTable = false;

window.setProfileSearchTerm = function(val) {
    profileSearchTerm = String(val || "").trim().toLowerCase();
    renderPlayerProfileCard();
};

window.selectProfilePlayer = function(playerId) {
    selectedProfilePlayerId = String(playerId);
    renderPlayerProfileCard();
};

window.stepProfilePlayer = function(delta) {
    if (!playersData.length) return;
    const idx = playersData.findIndex(pl => String(pl.id) === String(selectedProfilePlayerId));
    const nextIdx = idx === -1 ? 0 : (idx + delta + playersData.length) % playersData.length;
    selectedProfilePlayerId = String(playersData[nextIdx].id);
    renderPlayerProfileCard();
};

window.toggleFullMatrixTable = function() {
    showFullMatrixTable = !showFullMatrixTable;
    const wrap = document.querySelector(".matrix-container");
    const btn = document.getElementById("toggle-matrix-table-btn");
    if (wrap) wrap.style.display = showFullMatrixTable ? "" : "none";
    if (btn) btn.textContent = showFullMatrixTable ? "Dölj hela trupptabellen" : "Visa hela trupptabellen";
};

window.updatePlayerPrimaryPos = function(index, pos) {
    if (!playersData[index]) return;
    playersData[index].primaryPos = pos;
    savePlayersToStorage();
    renderPlayerProfileCard();
};

window.addPlayerDevNote = function(index) {
    if (!playersData[index]) return;
    const dateEl = document.getElementById("prof-note-date");
    const strEl = document.getElementById("prof-note-strengths");
    const focusEl = document.getElementById("prof-note-focus");
    const textEl = document.getElementById("prof-note-text");
    const strengths = (strEl?.value || "").trim();
    const focus = (focusEl?.value || "").trim();
    const note = (textEl?.value || "").trim();
    if (!strengths && !focus && !note) return;

    const existing = Array.isArray(playersData[index].devNotes) ? playersData[index].devNotes : [];
    playersData[index].devNotes = [
        {
            id: "note_" + Date.now(),
            date: (dateEl?.value || new Date().toISOString().slice(0, 10)),
            strengths,
            focus,
            note
        },
        ...existing
    ];
    savePlayersToStorage();
    renderPlayerProfileCard();
};

window.deletePlayerDevNote = function(index, noteId) {
    if (!playersData[index] || !Array.isArray(playersData[index].devNotes)) return;
    playersData[index].devNotes = playersData[index].devNotes.filter(n => n.id !== noteId);
    savePlayersToStorage();
    renderPlayerProfileCard();
};

const PLAYER_FILES_ENDPOINT = "https://if-molndal-p15.briola1980.workers.dev/api/player-files";

window.uploadPlayerAttachment = async function(index, inputEl) {
    const file = inputEl?.files?.[0];
    if (!file || !playersData[index]) return;
    const statusEl = document.getElementById("prof-upload-status");
    try {
        const user = firebase.auth().currentUser;
        if (!user) throw new Error("Du måste vara inloggad för att bifoga filer.");
        if (statusEl) statusEl.textContent = "Laddar upp " + file.name + "...";
        const token = await user.getIdToken();
        const formData = new FormData();
        formData.append("file", file);
        formData.append("playerId", String(playersData[index].id));

        const res = await fetch(PLAYER_FILES_ENDPOINT, {
            method: "POST",
            headers: { "Authorization": "Bearer " + token },
            body: formData
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Uppladdningen misslyckades.");

        const existing = Array.isArray(playersData[index].attachments) ? playersData[index].attachments : [];
        playersData[index].attachments = [
            {
                key: data.key,
                name: file.name,
                size: file.size,
                uploadedAt: new Date().toISOString().slice(0, 10)
            },
            ...existing
        ];
        savePlayersToStorage();
        renderPlayerProfileCard();
    } catch (err) {
        if (statusEl) statusEl.textContent = "Fel: " + err.message;
    } finally {
        if (inputEl) inputEl.value = "";
    }
};

window.openPlayerAttachment = async function(key, filename) {
    try {
        const user = firebase.auth().currentUser;
        if (!user) return;
        const token = await user.getIdToken();
        const res = await fetch(PLAYER_FILES_ENDPOINT + "?key=" + encodeURIComponent(key), {
            headers: { "Authorization": "Bearer " + token }
        });
        if (!res.ok) throw new Error("Kunde inte hämta filen.");
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.target = "_blank";
        a.download = filename || "bilaga";
        a.click();
    } catch (err) {
        alert(err.message);
    }
};

window.deletePlayerAttachment = async function(index, key) {
    if (!playersData[index]) return;
    try {
        const user = firebase.auth().currentUser;
        if (user) {
            const token = await user.getIdToken();
            await fetch(PLAYER_FILES_ENDPOINT + "?key=" + encodeURIComponent(key), {
                method: "DELETE",
                headers: { "Authorization": "Bearer " + token }
            });
        }
    } catch (_) {}
    playersData[index].attachments = (playersData[index].attachments || []).filter(f => f.key !== key);
    savePlayersToStorage();
    renderPlayerProfileCard();
};

function renderPlayerProfileCard() {
    const tbody = document.getElementById("matrix-tbody");
    if (!tbody) return;
    const matrixWrap = tbody.closest(".matrix-container");
    if (!matrixWrap) return;

    matrixWrap.style.display = showFullMatrixTable ? "" : "none";

    let host = document.getElementById("player-profile-host");
    if (!host) {
        host = document.createElement("div");
        host.id = "player-profile-host";
        host.className = "player-profile-host";
        matrixWrap.parentNode.insertBefore(host, matrixWrap);
    }

    if (!playersData.length) {
        host.innerHTML = `<p style="color:#64748b; font-size:0.9rem;">Inga spelare i truppen ännu.</p>`;
        return;
    }

    const filtered = playersData
        .filter(rawP => {
            const name = (rawP.name || "").toLowerCase();
            return !profileSearchTerm || name.includes(profileSearchTerm);
        })
        .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "sv"));

    const sortedAll = [...playersData].sort((a, b) =>
        String(a.name || "").localeCompare(String(b.name || ""), "sv")
    );

    if (!selectedProfilePlayerId || !playersData.some(pl => String(pl.id) === String(selectedProfilePlayerId))) {
        selectedProfilePlayerId = String((filtered[0] || sortedAll[0]).id);
    } else if (filtered.length && !filtered.some(pl => String(pl.id) === String(selectedProfilePlayerId))) {
        selectedProfilePlayerId = String(filtered[0].id);
    }

    const realIndex = playersData.findIndex(pl => String(pl.id) === String(selectedProfilePlayerId));
    const rawP = playersData[realIndex];
    const p = normalizePlayerScores(rawP);
    const detectedPos = String(
        rawP.primaryPos ||
        rawP.position ||
        rawP.pos ||
        (Array.isArray(rawP.preferredPositions) && rawP.preferredPositions[0]) ||
        p.primaryPos ||
        p.position ||
        ""
    ).trim();
    p.primaryPos = detectedPos;

    const avgNum = parseFloat(getPlayerLevel(p));
    const weightedNum = getPlayerWeightedIndex(p);
    const roundedAvg = getRoundedLevelInt(avgNum);
    const roundedWeighted = getRoundedLevelInt(weightedNum);
    const ratingOptions = [1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0];
    const basePosOptions = ["", "MV", "Back", "Mittfält", "Forward", "MM"];
    const posOptions = (detectedPos && !basePosOptions.includes(detectedPos))
        ? [...basePosOptions, detectedPos]
        : basePosOptions;

    const selectOptions = (filtered.length ? filtered : playersData).map(pl => {
        const norm = normalizePlayerScores(pl);
        const sel = String(pl.id) === String(selectedProfilePlayerId) ? "selected" : "";
        return `<option value="${pl.id}" ${sel}>${norm.name} (${getPlayerLevel(norm)})</option>`;
    }).join("");

    const renderRatingSelect = (field, label) => {
        const currentVal = normalizeRating(p[field], 2.5);
        const tier = getRatingTier(currentVal);
        const opts = ratingOptions.map(val => {
            const formatted = val.toFixed(1);
            const selected = Math.abs(currentVal - val) < 0.01 ? "selected" : "";
            return `<option value="${formatted}" ${selected}>${formatted}</option>`;
        }).join("");
        return `
            <div class="prof-rating-item">
                <span class="prof-rating-label">${label}</span>
                <select class="level-${tier}" onchange="updateScore(${realIndex}, '${field}', this.value)">${opts}</select>
            </div>
        `;
    };

    const notesHtml = (p.devNotes || []).length
        ? p.devNotes.map(n => `
            <div class="prof-note-item">
                <div class="prof-note-head">
                    <strong>📅 ${n.date || ""}</strong>
                    <button type="button" class="prof-mini-del" onclick="deletePlayerDevNote(${realIndex}, '${n.id}')">Ta bort</button>
                </div>
                ${n.strengths ? `<div><strong>Styrkor:</strong> ${n.strengths}</div>` : ""}
                ${n.focus ? `<div><strong>Fokus / mål:</strong> ${n.focus}</div>` : ""}
                ${n.note ? `<div style="margin-top:0.2rem; color:#334155;">${n.note}</div>` : ""}
            </div>
        `).join("")
        : `<p style="font-size:0.82rem; color:#64748b; margin:0.25rem 0 0;">Inga utvecklingssamtal noterade ännu.</p>`;

    const filesHtml = (p.attachments || []).length
        ? p.attachments.map(f => `
            <div class="prof-file-item">
                <button type="button" class="prof-file-link" onclick="openPlayerAttachment('${f.key}', '${(f.name || "bilaga").replace(/'/g, "")}')">📎 ${f.name} (${f.uploadedAt || ""})</button>
                <button type="button" class="prof-mini-del" onclick="deletePlayerAttachment(${realIndex}, '${f.key}')">Ta bort</button>
            </div>
        `).join("")
        : `<p style="font-size:0.82rem; color:#64748b; margin:0.25rem 0 0;">Inga bifogade filer ännu.</p>`;

    const todayStr = new Date().toISOString().slice(0, 10);

    host.innerHTML = `
        <div class="prof-toolbar">
            <input type="search" id="prof-search-input" value="${profileSearchTerm.replace(/"/g, "&quot;")}" oninput="setProfileSearchTerm(this.value)" placeholder="🔍 Sök spelare på namn..." aria-label="Sök spelare på namn" />
            <div class="prof-select-row">
                <button type="button" class="prof-nav-btn" onclick="stepProfilePlayer(-1)" title="Föregående spelare">← Föregående</button>
                <select id="prof-player-select" onchange="selectProfilePlayer(this.value)" aria-label="Välj spelare">${selectOptions}</select>
                <button type="button" class="prof-nav-btn" onclick="stepProfilePlayer(1)" title="Nästa spelare">Nästa →</button>
            </div>
        </div>

        <div class="player-profile-card">
            <div class="prof-header">
                <div>
                    <h3 style="margin:0; font-size:1.15rem;">${p.name}</h3>
                    <div style="display:flex; gap:0.5rem; align-items:center; flex-wrap:wrap; margin-top:0.35rem;">
                        <label style="font-size:0.8rem; color:#475569; font-weight:600;">Position 2-3-1:
                            <select onchange="updatePlayerPrimaryPos(${realIndex}, this.value)" style="margin-left:0.25rem; padding:0.2rem 0.4rem; border-radius:4px; border:1px solid #cbd5e1; font-size:0.82rem;">
                                ${posOptions.map(pos => `<option value="${pos}" ${p.primaryPos === pos ? "selected" : ""}>${pos || "Ej vald"}</option>`).join("")}
                            </select>
                        </label>
                    </div>
                </div>
                <div class="prof-badges">
                    <span class="badge-level-${roundedAvg}">Snitt: <strong>${avgNum.toFixed(1)}</strong></span>
                    <span class="badge-level-${roundedWeighted}">Viktat: <strong>${weightedNum.toFixed(2)}</strong></span>
                </div>
            </div>

            <div class="prof-ratings-grid">
                ${renderRatingSelect("tact", "Taktik")}
                ${renderRatingSelect("tech", "Teknik")}
                ${renderRatingSelect("ment", "Mentalitet")}
                ${renderRatingSelect("phys", "Fysik")}
            </div>

            <div class="prof-section">
                <h4 style="margin:0 0 0.4rem; font-size:0.95rem;">🗣️ Utvecklingssamtal & anteckningar</h4>
                <div class="prof-note-form">
                    <div class="prof-note-form-row">
                        <input type="date" id="prof-note-date" value="${todayStr}" />
                        <input type="text" id="prof-note-strengths" placeholder="Styrkor (t.ex. speluppfattning, första touch)" />
                        <input type="text" id="prof-note-focus" placeholder="Fokusområde / eget mål" />
                    </div>
                    <textarea id="prof-note-text" rows="2" placeholder="Fri anteckning från samtalet..."></textarea>
                    <button type="button" class="prof-primary-btn" onclick="addPlayerDevNote(${realIndex})">+ Spara samtalsanteckning</button>
                </div>
                <div class="prof-notes-list">${notesHtml}</div>
            </div>

            <div class="prof-section">
                <h4 style="margin:0 0 0.4rem; font-size:0.95rem;">📎 Bifogade filer (Cloudflare)</h4>
                <div style="display:flex; gap:0.5rem; align-items:center; flex-wrap:wrap;">
                    <input type="file" id="prof-file-input" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.txt" onchange="uploadPlayerAttachment(${realIndex}, this)" />
                    <span id="prof-upload-status" style="font-size:0.8rem; color:#475569;"></span>
                </div>
                <div class="prof-files-list">${filesHtml}</div>
            </div>
        </div>

        <div style="margin-top:0.6rem; text-align:right;">
            <button type="button" id="toggle-matrix-table-btn" class="prof-secondary-btn" onclick="toggleFullMatrixTable()">${showFullMatrixTable ? "Dölj hela trupptabellen" : "Visa hela trupptabellen"}</button>
        </div>
    `;
}

function renderMatrixTable() {
    const tbody = document.getElementById('matrix-tbody');
    if (!tbody) return;

    const ratingOptions = [1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0];

    tbody.innerHTML = playersData.map((rawP) => {
        const p = normalizePlayerScores(rawP);
        const realIndex = playersData.findIndex(item => item.id === rawP.id);
        const avgNum = parseFloat(getPlayerLevel(p));
        const weightedNum = getPlayerWeightedIndex(p);
        const roundedAvg = getRoundedLevelInt(avgNum);
        const roundedWeighted = getRoundedLevelInt(weightedNum);

        const renderRatingSelect = (field) => {
            const currentVal = normalizeRating(p[field], 2.5);
            const tier = getRatingTier(currentVal);
            const optionsHtml = ratingOptions.map((val) => {
                const formatted = val.toFixed(1);
                const selected = Math.abs(currentVal - val) < 0.01 ? 'selected' : '';
                return `<option value="${formatted}" ${selected}>${formatted}</option>`;
            }).join('');

            return `<select class="level-${tier}" style="width:68px; padding:0.2rem 0.25rem; margin:0; font-size:0.82rem; font-weight:700; border-radius:4px;" onchange="updateScore(${realIndex}, '${field}', this.value)">${optionsHtml}</select>`;
        };

        return `
            <tr data-player-id="${rawP.id}">
                <td style="text-align:left; font-weight:600;">${p.name}</td>
                <td>${renderRatingSelect('tact')}</td>
                <td>${renderRatingSelect('tech')}</td>
                <td>${renderRatingSelect('ment')}</td>
                <td>${renderRatingSelect('phys')}</td>
                <td><span id="avg-${realIndex}" class="badge-level-${roundedAvg}"><strong>${avgNum.toFixed(1)}</strong></span></td>
                <td><span class="badge-level-${roundedWeighted}" style="font-size:0.75rem;">${weightedNum.toFixed(2)}</span></td>
            </tr>
        `;
    }).join('');

    renderPlayerProfileCard();
}

window.updateScore = function(index, field, val) {
    if (!playersData[index]) return;
    const normalizedVal = normalizeRating(val, 2.5);
    playersData[index][field] = normalizedVal;
    playersData[index] = normalizePlayerScores(playersData[index]);
    savePlayersToStorage();
    renderMatrixTable();
    renderPlayerRows();
    renderTacticsUI();
    renderMatchUI();

    applyMobileMatrixFilter();
};

function sortPlayersList() {
    const col = currentSortCol || 'name';
    const asc = currentSortCol ? sortAsc : true;

    playersData.sort((a, b) => {
        let valA, valB;
        if (col === 'name') {
            valA = String(a.name || '').trim();
            valB = String(b.name || '').trim();
            return asc
                ? valA.localeCompare(valB, 'sv', { sensitivity: 'base' })
                : valB.localeCompare(valA, 'sv', { sensitivity: 'base' });
        } else if (col === 'avg') {
            valA = parseFloat(getPlayerLevel(a));
            valB = parseFloat(getPlayerLevel(b));
        } else {
            valA = normalizeRating(a[col], 2.5);
            valB = normalizeRating(b[col], 2.5);
        }

        if (valA < valB) return asc ? -1 : 1;
        if (valA > valB) return asc ? 1 : -1;
        return String(a.name || '').localeCompare(String(b.name || ''), 'sv', { sensitivity: 'base' });
    });
}

window.toggleAddPlayerForm = function() {
    const container = document.getElementById('add-player-form-container');
    const toggleBtn = document.getElementById('toggle-add-player-btn');
    if (!container) return;

    const isHidden = container.style.display === 'none' || getComputedStyle(container).display === 'none';
    container.style.display = isHidden ? 'block' : 'none';
    if (toggleBtn) {
        toggleBtn.style.display = isHidden ? 'none' : 'inline-block';
    }
    if (isHidden) {
        const nameInput = document.getElementById('new-player-name');
        if (nameInput) nameInput.focus();
    }
};

window.addPlayer = function() {
    const nameInput = document.getElementById('new-player-name');
    const posSelect = document.getElementById('new-player-position');
    const levelSelect = document.getElementById('new-player-level');

    const name = nameInput ? nameInput.value.trim() : "";
    if (!name) {
        alert("Skriv in ett namn.");
        return;
    }

    const selectedPos = posSelect && posSelect.value ? posSelect.value : "MM";
    const initialScore = normalizeRating(levelSelect ? levelSelect.value : 2.0, 2.0);

    playersData.push({
        id: Date.now(),
        name: name,
        tact: initialScore,
        tech: initialScore,
        ment: initialScore,
        phys: initialScore,
        position: selectedPos,
        preferredPositions: [selectedPos]
    });

    sortPlayersList();
    savePlayersToStorage();

    if (nameInput) nameInput.value = "";
    if (posSelect) posSelect.value = "MM";
    if (levelSelect) levelSelect.value = "2.0";

    const container = document.getElementById('add-player-form-container');
    const toggleBtn = document.getElementById('toggle-add-player-btn');
    if (container) container.style.display = 'none';
    if (toggleBtn) toggleBtn.style.display = 'inline-block';

    renderPlayerRows();
    renderMatrixTable();
    renderTacticsUI();
    renderMatchUI();
    renderWorkoutAttendance();
};

window.removePlayer = function(id) {
    const pToRemove = playersData.find(p => p.id === id);
    if (pToRemove && confirm(`Ta bort ${pToRemove.name}?`)) {
        playersData = playersData.filter(p => p.id !== id);

        Object.keys(placedSlots).forEach(slotKey => {
            if (placedSlots[slotKey] === id) delete placedSlots[slotKey];
        });
        Object.keys(matchPlacedSlots).forEach(slotKey => {
            if (matchPlacedSlots[slotKey] === id) delete matchPlacedSlots[slotKey];
        });

        delete matchBenchPlayers[id];
        selectedPlayerIds = selectedPlayerIds.filter(selectedId => selectedId !== id);
        matchSelectedPlayerIds = matchSelectedPlayerIds.filter(selectedId => selectedId !== id);

        syncAllToCloud();
        renderPlayerRows();
        renderMatrixTable();
        renderTacticsUI();
        renderMatchUI();
    }
};

function renderTacticsUI() {
    const tacticsContainer = document.getElementById('tactics-squad-list');
    const pitchTokens = document.getElementById('pitch-tokens');
    const searchInput = document.getElementById('tactics-search');
    if (!tacticsContainer || !pitchTokens) return;

    const searchQuery = searchInput ? searchInput.value.toLowerCase().trim() : "";

    const activeLevels = [];
    for (let i = 1; i <= 5; i++) {
        const chk = document.getElementById(`tactics-lvl-${i}`);
        if (chk && chk.checked) activeLevels.push(i);
    }

    const filteredPlayers = playersData.filter(p => {
        const matchesName = p.name.toLowerCase().includes(searchQuery);
        const avgNum = parseFloat(getPlayerLevel(p));
        const roundedAvg = getRoundedLevelInt(avgNum);
        const matchesLevel = activeLevels.includes(roundedAvg);
        return matchesName && matchesLevel;
    });

    const playerSlotMap = {};
    Object.keys(placedSlots).forEach(sk => {
        const pid = placedSlots[sk].playerId;
        if (pid) playerSlotMap[pid] = sk;
    });

    const placedPlayerIds = Object.values(placedSlots).map(s => s.playerId).filter(id => id !== null);

    tacticsContainer.innerHTML = filteredPlayers.map((p) => {
        const isPlaced = placedPlayerIds.includes(p.id);
        const isSelected = selectedPlayerIds.includes(p.id);
        const avgNum = parseFloat(getPlayerLevel(p));
        const roundedAvg = getRoundedLevelInt(avgNum);
        const currentAssignedSlot = playerSlotMap[p.id] || "";

        return `
            <div class="tactics-player-row ${isPlaced ? 'placed' : ''}">
                <div class="tactics-player-info">
                    <div class="tactics-player-left" onclick="toggleTacticsSelection(${p.id})">
                        <strong style="cursor:pointer;">${p.name}</strong>
                        <span class="badge-level-${roundedAvg}" style="font-size:0.65rem; padding:0.1rem 0.3rem;">Snitt: ${avgNum.toFixed(1)}</span>
                        ${isPlaced ? '<span style="color:#1565c0; font-size:0.75rem;">(Utplacerad)</span>' : ''}
                    </div>
                    <div style="display: flex; align-items: center; gap: 0.4rem;">
                        <select class="tactics-pos-select" onchange="assignPlayerToTacticsRole(${p.id}, this.value)" onclick="event.stopPropagation()">
                            <option value="" ${!currentAssignedSlot ? 'selected' : ''} disabled>Välj roll/pos...</option>
                            ${Object.keys(placedSlots).map(sk => `<option value="${sk}" ${currentAssignedSlot === sk ? 'selected' : ''}>Start: ${placedSlots[sk].posName}</option>`).join('')}
                        </select>
                        <input type="checkbox" ${isSelected ? 'checked' : ''} onchange="toggleTacticsSelection(${p.id})">
                    </div>
                </div>
            </div>
        `;
    }).join('');

    pitchTokens.innerHTML = Object.keys(placedSlots).map(slotKey => {
        const slotData = placedSlots[slotKey];
        const playerId = slotData.playerId;
        const coord = slotData.coord;
        const posName = slotData.posName;

        if (!playerId) {
            return `
                <div class="token empty-slot" style="top: ${coord.y}%; left: ${coord.x}%;" title="Ledig plats: ${posName}" onclick="handleSlotClick('${slotKey}')">
                    <span style="font-size:7px;">LEDIG</span>
                    <span class="token-pos-tag">${posName}</span>
                </div>
            `;
        } else {
            const player = playersData.find(p => p.id == playerId);
            if (!player) {
                return `
                    <div class="token empty-slot" style="top: ${coord.y}%; left: ${coord.x}%;" title="Ledig plats: ${posName}" onclick="handleSlotClick('${slotKey}')">
                        <span style="font-size:7px;">LEDIG</span>
                        <span class="token-pos-tag">${posName}</span>
                    </div>
                `;
            }
            const initials = player.name.split(' ').map(n => n[0]).join('');
            const isSelected = selectedPlayerIds.includes(Number(playerId));
            return `
                <div class="token ${isSelected ? 'selected' : ''}" style="top: ${coord.y}%; left: ${coord.x}%;" title="${player.name} (${posName})" onclick="event.stopPropagation(); handleSlotClick('${slotKey}')">
                    <span>${initials}</span>
                    <span class="token-pos-tag">${posName}</span>
                </div>
            `;
        }
    }).join('');
}

window.toggleTacticsSelection = function(id) {
    const index = selectedPlayerIds.indexOf(id);
    if (index > -1) { selectedPlayerIds.splice(index, 1); } else { selectedPlayerIds.push(id); }
    renderTacticsUI();
};

window.selectAllTacticsPlayers = function(status) {
    selectedPlayerIds = status ? playersData.map(p => p.id) : [];
    renderTacticsUI();
};

window.applyFormation = function(formName) {
    const slots = formationSlots[formName];
    if (!slots) return;
    placedSlots = {};
    slots.forEach((s, idx) => {
        const slotKey = `slot_${idx}`;
        placedSlots[slotKey] = {
            posName: s.posName,
            role: s.role,
            coord: s.coord,
            playerId: null
        };
    });
    savePlacedSlotsToStorage();
    renderTacticsUI();
};

window.assignPlayerToTacticsRole = function(id, slotKey) {
    Object.keys(placedSlots).forEach(sk => {
        if (placedSlots[sk].playerId === id) placedSlots[sk].playerId = null;
    });
    if (placedSlots[slotKey]) {
        placedSlots[slotKey].playerId = id;
    }
    savePlacedSlotsToStorage();
    renderTacticsUI();
};

window.handleSlotClick = function(slotKey) {
    const slot = placedSlots[slotKey];
    if (!slot) return;

    if (selectedPlayerIds.length > 0) {
        const playerId = selectedPlayerIds[0];
        Object.keys(placedSlots).forEach(sk => {
            if (placedSlots[sk].playerId === playerId) placedSlots[sk].playerId = null;
        });
        slot.playerId = playerId;
        selectedPlayerIds.shift();
    } else {
        if (slot.playerId) {
            slot.playerId = null;
        } else {
            alert(`Plats: ${slot.posName}. Markera en spelare i listan ovan och klicka sedan här för att placera.`);
        }
    }
    savePlacedSlotsToStorage();
    renderTacticsUI();
};

window.clearTactics = function() {
    placedSlots = {};
    selectedPlayerIds = [];
    savePlacedSlotsToStorage();
    renderTacticsUI();
};

function renderMatchUI() {
    const squadContainer = document.getElementById('match-squad-list');
    const pitchTokens = document.getElementById('match-pitch-tokens');
    const benchBox = document.getElementById('match-sideline-bench-content');
    const avgBadge = document.getElementById('match-avg-badge');
    const searchInput = document.getElementById('match-search');
    if (!squadContainer || !pitchTokens || !benchBox || !avgBadge) return;

    const searchQuery = searchInput ? searchInput.value.toLowerCase().trim() : "";

    const existingCheckboxes = Array.from(document.querySelectorAll('.match-part-chk'));
    const hasExistingState = existingCheckboxes.length > 0;
    const prevCheckedSet = new Set(
        existingCheckboxes
            .filter(cb => cb.checked)
            .map(cb => parseInt(cb.getAttribute('data-player-id'), 10))
    );

    const filteredPlayers = playersData.filter(p => p.name.toLowerCase().includes(searchQuery));

    const playerMatchSlotMap = {};
    Object.keys(matchPlacedSlots).forEach(sk => {
        const pid = matchPlacedSlots[sk].playerId;
        if (pid) playerMatchSlotMap[pid] = sk;
    });

    const placedMatchPlayerIds = Object.values(matchPlacedSlots).map(s => s.playerId).filter(id => id !== null);

    squadContainer.innerHTML = filteredPlayers.map((p) => {
        const isPlaced = placedMatchPlayerIds.includes(p.id);
        const isBench = matchBenchPlayers[p.id] !== undefined;
        const avgNum = parseFloat(getPlayerLevel(p));
        const isChecked = hasExistingState ? prevCheckedSet.has(p.id) : true;
        const prefs = (p.preferredPositions && p.preferredPositions.length) ? p.preferredPositions.join(", ") : (p.position || "MM");

        let currentAssignedVal = "";
        if (isBench) currentAssignedVal = "ERSATTARE";
        else if (playerMatchSlotMap[p.id]) currentAssignedVal = playerMatchSlotMap[p.id];

        let statusBadge = '';
        if (isPlaced) statusBadge = '<span style="color:#1565c0; font-size:0.75rem; font-weight:600;">(Plan)</span>';
        if (isBench) statusBadge = '<span style="color:#d97706; font-size:0.75rem; font-weight:600;">(Bänk)</span>';

        return `
            <div class="tactics-player-row ${isPlaced ? 'placed' : ''} ${isBench ? 'bench' : ''}">
                <div class="tactics-player-info">
                    <label class="tactics-player-left" style="margin-bottom:0; font-weight:normal;">
                        <input type="checkbox" class="match-part-chk" data-player-id="${p.id}" ${isChecked ? 'checked' : ''} onchange="updateMatchParticipantCount()" style="width:auto; margin-bottom:0;">
                        <strong>${p.name}</strong>
                        <span style="font-size:0.72rem; color:#6c757d;">${prefs} · Snitt ${avgNum.toFixed(1)}</span>
                        ${statusBadge}
                    </label>
                    <select class="tactics-pos-select" onchange="assignPlayerToMatchRole(${p.id}, this.value)" onclick="event.stopPropagation()">
                        <option value="" ${!currentAssignedVal ? 'selected' : ''} disabled>Position...</option>
                        <option value="ERSATTARE" ${currentAssignedVal === 'ERSATTARE' ? 'selected' : ''}>Ersättare</option>
                        ${Object.keys(matchPlacedSlots).map(sk => `<option value="${sk}" ${currentAssignedVal === sk ? 'selected' : ''}>${matchPlacedSlots[sk].posName}</option>`).join('')}
                    </select>
                </div>
            </div>
        `;
    }).join('');

    updateMatchParticipantCount();

    const benchIds = Object.keys(matchBenchPlayers);
    if (benchIds.length === 0) {
        benchBox.innerHTML = '<p style="font-size:0.75rem; color:#6c757d; text-align:center;">Inga ersättare.</p>';
    } else {
        benchBox.innerHTML = benchIds.map(id => {
            const player = playersData.find(p => p.id == id);
            if (!player) return '';
            const avgNum = parseFloat(getPlayerLevel(player));
            const roundedAvg = getRoundedLevelInt(avgNum);
            return `<div class="bench-item-card">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <strong>${player.name}</strong>
                    <button class="btn btn-danger no-print" style="padding:0.1rem 0.3rem; font-size:0.6rem; width:auto; margin-bottom:0;" onclick="removeFromMatchBench(${player.id})">X</button>
                </div>
                <div><span class="badge-level-${roundedAvg}" style="font-size:0.6rem; padding:0.05rem 0.2rem;">Snitt: ${avgNum.toFixed(1)}</span> (Ersättare)</div>
            </div>`;
        }).join('');
    }

    let totalScore = 0;
    let placedCount = 0;
    pitchTokens.innerHTML = Object.keys(matchPlacedSlots).map(slotKey => {
        const slotData = matchPlacedSlots[slotKey];
        const playerId = slotData.playerId;
        const coord = slotData.coord;
        const posName = slotData.posName;

        if (!playerId) {
            return `
                <div class="token empty-slot" style="top: ${coord.y}%; left: ${coord.x}%;" title="Ledig plats: ${posName}" onclick="handleMatchSlotClick('${slotKey}')">
                    <span style="font-size:7px;">LEDIG</span>
                    <span class="token-pos-tag">${posName}</span>
                </div>
            `;
        } else {
            const player = playersData.find(p => p.id == playerId);
            if (!player) {
                return `
                    <div class="token empty-slot" style="top: ${coord.y}%; left: ${coord.x}%;" title="Ledig plats: ${posName}" onclick="handleMatchSlotClick('${slotKey}')">
                        <span style="font-size:7px;">LEDIG</span>
                        <span class="token-pos-tag">${posName}</span>
                    </div>
                `;
            }
            totalScore += parseFloat(getPlayerLevel(player));
            placedCount++;

            const initials = player.name.split(' ').map(n => n[0]).join('');
            const isSelected = matchSelectedPlayerIds.includes(Number(playerId));
            return `
                <div class="token ${isSelected ? 'selected' : ''}" style="top: ${coord.y}%; left: ${coord.x}%;" title="${player.name} (${posName})" onclick="event.stopPropagation(); handleMatchSlotClick('${slotKey}')">
                    <span>${initials}</span>
                    <span class="token-pos-tag">${posName}</span>
                </div>
            `;
        }
    }).join('');

    if (placedCount > 0) {
        const teamAvg = (totalScore / placedCount).toFixed(1);
        avgBadge.innerText = `Lagets snitt: ${teamAvg}`;
        avgBadge.style.display = 'block';
    } else {
        avgBadge.style.display = 'none';
    }
}

window.updateMatchParticipantCount = function() {
    const countBadge = document.getElementById("match-participants-count");
    if (!countBadge) return;
    const checked = document.querySelectorAll(".match-part-chk:checked").length;
    const total = playersData.length;
    countBadge.textContent = `${checked} av ${total} deltagare valda`;
};

window.applyMatchFormation = function(formName) {
    const slots = formationSlots[formName];
    if (!slots) return;
    const sel = document.getElementById("match-formation-select");
    if (sel) sel.value = formName;
    matchPlacedSlots = {};
    slots.forEach((s, idx) => {
        const slotKey = `match_slot_${idx}`;
        matchPlacedSlots[slotKey] = {
            posName: s.posName,
            role: s.role,
            coord: s.coord,
            playerId: null
        };
    });
    saveMatchPlacedSlotsToStorage();
    renderMatchUI();
};

window.handleMatchSlotClick = function(slotKey) {
    const slot = matchPlacedSlots[slotKey];
    if (!slot) return;

    if (matchSelectedPlayerIds.length > 0) {
        const playerId = matchSelectedPlayerIds[0];
        delete matchBenchPlayers[playerId];
        Object.keys(matchPlacedSlots).forEach(sk => {
            if (matchPlacedSlots[sk].playerId === playerId) matchPlacedSlots[sk].playerId = null;
        });
        slot.playerId = playerId;
        matchSelectedPlayerIds.shift();
    } else {
        if (slot.playerId) {
            slot.playerId = null;
        } else {
            alert(`Plats: ${slot.posName}. Välj spelarens position i listan ovan eller klicka på en utplacerad spelare för att flytta.`);
        }
    }
    saveMatchPlacedSlotsToStorage();
    renderMatchUI();
};

window.assignPlayerToMatchRole = function(id, val) {
    if (val === 'ERSATTARE') {
        matchBenchPlayers[id] = true;
        Object.keys(matchPlacedSlots).forEach(sk => {
            if (matchPlacedSlots[sk].playerId === id) matchPlacedSlots[sk].playerId = null;
        });
    } else {
        delete matchBenchPlayers[id];
        Object.keys(matchPlacedSlots).forEach(sk => {
            if (matchPlacedSlots[sk].playerId === id) matchPlacedSlots[sk].playerId = null;
        });
        if (matchPlacedSlots[val]) {
            matchPlacedSlots[val].playerId = id;
        }
    }
    saveMatchPlacedSlotsToStorage();
    renderMatchUI();
};

window.removeFromMatchBench = function(id) {
    delete matchBenchPlayers[id];
    saveMatchPlacedSlotsToStorage();
    renderMatchUI();
};

window.toggleMatchSelection = function(id) {
    const index = matchSelectedPlayerIds.indexOf(id);
    if (index > -1) { matchSelectedPlayerIds.splice(index, 1); } else { matchSelectedPlayerIds.push(id); }
    renderMatchUI();
};

window.selectAllMatchPlayers = function(status) {
    document.querySelectorAll('.match-part-chk').forEach(chk => {
        chk.checked = !!status;
    });
    updateMatchParticipantCount();
};

window.clearMatchTactics = function() {
    matchPlacedSlots = {};
    matchBenchPlayers = {};
    matchSelectedPlayerIds = [];
    saveMatchPlacedSlotsToStorage();
    renderMatchUI();
};

window.saveCurrentMatchTeamAsNamed = function() {
    const teamName = prompt("Ange namn på matchtrupp/lag (t.ex. Match mot Fässberg):");
    if (!teamName || !teamName.trim()) return;
    savedMatchTeamsData[teamName.trim()] = {
        placedSlots: matchPlacedSlots,
        bench: matchBenchPlayers,
        players: playersData
    };
    syncAllToCloud();
    updateMatchSavedTeamsDropdown();
    alert(`Matchlaget "${teamName}" har sparats!`);
};

function updateMatchSavedTeamsDropdown() {
    const selectEl = document.getElementById('match-saved-teams-select');
    if (!selectEl) return;
    const keys = Object.keys(savedMatchTeamsData);
    if (keys.length === 0) {
        selectEl.innerHTML = '<option value="">Inga sparade matchlag ännu</option>';
        return;
    }
    selectEl.innerHTML = '<option value="">-- Välj sparat matchlag --</option>' + keys.map(name => `<option value="${name}">${name}</option>`).join('');
}

window.loadSelectedMatchTeam = function() {
    const selectEl = document.getElementById('match-saved-teams-select');
    const teamName = selectEl.value;
    if (!teamName) return;
    if (savedMatchTeamsData[teamName]) {
        matchPlacedSlots = savedMatchTeamsData[teamName].placedSlots || savedMatchTeamsData[teamName].placed || {};
        matchBenchPlayers = savedMatchTeamsData[teamName].bench || {};
        if (savedMatchTeamsData[teamName].players) {
            playersData = savedMatchTeamsData[teamName].players.map(normalizePlayerScores);
        }
        syncAllToCloud();
        renderMatchUI();
        renderPlayerRows();
        renderMatrixTable();
        alert(`Matchlaget "${teamName}" har laddats!`);
    }
};

function shareOrDownloadCanvas(canvas, filename, title, text) {
    canvas.toBlob(blob => {
        const file = new File([blob], filename, { type: "image/png" });

        if (navigator.canShare && navigator.canShare({ files: [file] })) {
            navigator.share({
                files: [file],
                title: title,
                text: text
            }).catch(error => {
                if (error.name !== 'AbortError') {
                    fallbackDownload(canvas, filename);
                }
            });
        } else {
            fallbackDownload(canvas, filename);
        }
    }, 'image/png');
}

function fallbackDownload(canvas, filename) {
    const imageData = canvas.toDataURL("image/png");
    const link = document.createElement('a');
    link.href = imageData;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

window.exportWorkoutGroupsSnapshot = function() {
    const containerElement = document.getElementById('workout-groups-content');
    if (!containerElement) return;

    html2canvas(containerElement, { scale: 2, useCORS: true }).then(canvas => {
        shareOrDownloadCanvas(canvas, 'traningsgrupper-if-molndal.png', 'Träningsgrupper', 'Här är dagens träningsgrupper för IF Mölndal P-2015');
    }).catch(() => {
        alert("Kunde inte skapa bilden.");
    });
};

window.exportTacticsSnapshot = function() {
    const pitchElement = document.getElementById('tactics-pitch-area');
    if (!pitchElement) return;

    html2canvas(pitchElement, { scale: 2, useCORS: true }).then(canvas => {
        shareOrDownloadCanvas(canvas, 'taktik-if-molndal.png', 'Taktik', 'Laguppställning för IF Mölndal P-2015');
    }).catch(() => {
        alert("Kunde inte skapa bilden.");
    });
};

window.exportMatchSnapshot = function() {
    const exportArea = document.getElementById('match-export-area');
    if (!exportArea) return;

    html2canvas(exportArea, { scale: 2, useCORS: true }).then(canvas => {
        shareOrDownloadCanvas(canvas, 'matchlag-if-molndal.png', 'Matchlag & Ersättare', 'Matchlag och avbytare för IF Mölndal P-2015');
    }).catch(() => {
        alert("Kunde inte skapa bilden.");
    });
};

window.saveCurrentTeamAsNamed = function() {
    const teamName = prompt("Ange namn på laguppställningen (t.ex. Matchlag Blå):");
    if (!teamName || !teamName.trim()) return;
    savedTeamsData[teamName.trim()] = {
        placedSlots: placedSlots,
        players: playersData
    };
    syncAllToCloud();
    updateSavedTeamsDropdown();
    alert(`Laget "${teamName}" har sparats!`);
};

function updateSavedTeamsDropdown() {
    const selectEl = document.getElementById('saved-teams-select');
    if (!selectEl) return;
    const keys = Object.keys(savedTeamsData);
    if (keys.length === 0) {
        selectEl.innerHTML = '<option value="">Inga sparade lag ännu</option>';
        return;
    }
    selectEl.innerHTML = '<option value="">-- Välj sparat lag --</option>' + keys.map(name => `<option value="${name}">${name}</option>`).join('');
}

window.loadSelectedTeam = function() {
    const selectEl = document.getElementById('saved-teams-select');
    const teamName = selectEl.value;
    if (!teamName) return;
    if (savedTeamsData[teamName]) {
        placedSlots = savedTeamsData[teamName].placedSlots || savedTeamsData[teamName].placed || {};
        if (savedTeamsData[teamName].players) {
            playersData = savedTeamsData[teamName].players.map(normalizePlayerScores);
        }
        syncAllToCloud();
        renderTacticsUI();
        renderPlayerRows();
        renderMatrixTable();
        alert(`Laget "${teamName}" har laddats!`);
    }
};

function workoutMatchesFocus(ex, focusLabel) {
    const target = normalizeMatchText(focusLabel);
    if (!target) return false;

    const exFocus = normalizeMatchText(ex.focus);
    const exCats = getExerciseCategories(ex).map(c => normalizeMatchText(c));
    const combinedText = normalizeMatchText(
        `${ex.focus || ""} ${ex.category || ""} ${exCats.join(" ")} ${ex.name || ""} ${ex.desc || ""}`
    );

    if (exFocus === target || exCats.includes(target)) {
        return true;
    }

    if (target.includes("pass") || target.includes("tillslag")) {
        return combinedText.includes("pass") || combinedText.includes("tillslag");
    }

    if (target.includes("press")) {
        return exFocus.includes("press") || combinedText.includes("presspel");
    }

    if (target.includes("vänd")) {
        return exFocus.includes("vänd") || combinedText.includes("spelvänd");
    }

    if (target.includes("uppspel")) {
        return exFocus.includes("uppspel") || combinedText.includes("uppspel");
    }

    if (target.includes("fast")) {
        return exFocus.includes("fast") || combinedText.includes("fasta");
    }

    return exFocus.includes(target) || combinedText.includes(target);
}

window.generateWorkout = function() {
    const ctx = getSessionSizingContext();
    if (ctx.totalPlayers === 0) {
        alert("Inga spelare är markerade som närvarande i listan!");
        return;
    }

    const hiddenPlayersInput = document.getElementById('gen-players');
    if (hiddenPlayersInput) hiddenPlayersInput.value = ctx.totalPlayers;

    const allEx = getAllExercises();
    if (allEx.length === 0) {
        alert("Övningsbanken är tom. Lägg till övningar först.");
        return;
    }

    const totalDuration = parseInt(document.getElementById('gen-duration').value, 10) || 90;
    const format = document.getElementById('gen-format').value || '7v7';
    const effectiveMinPlayers = ctx.hasGroups ? ctx.minGroupSize : ctx.totalPlayers;

    const selectedFocuses = Array.from(
        document.querySelectorAll('#generator .session-focus-chk:checked, #generator .ex-focus-chk:checked')
    ).map(chk => chk.value);

    let selectedExercises = [];
    const usedIds = new Set();

    const warmUpTime = Math.min(15, Math.max(10, Math.round(totalDuration * 0.2)));
    let availableWarmups = allEx.filter(ex => getExerciseCategories(ex).includes("Uppvärmning") && (!ex.minP || ex.minP <= effectiveMinPlayers));
    if (availableWarmups.length === 0) availableWarmups = allEx.filter(ex => getExerciseCategories(ex).includes("Uppvärmning"));
    const warmupEx = availableWarmups[Math.floor(Math.random() * availableWarmups.length)] || allEx[0];
    if (warmupEx) {
        selectedExercises.push({ ...warmupEx, customTime: warmUpTime, roleTitle: "Uppvärmning" });
        if (warmupEx.id != null) usedIds.add(warmupEx.id);
    }

    const focusList = selectedFocuses.length > 0 ? selectedFocuses : ["Pass/Tillslag", "Uppspel & Ytor", "Avslut"];
    const remainingTime = Math.max(15, totalDuration - warmUpTime);
    const timePerFocus = Math.max(10, Math.floor(remainingTime / focusList.length));

    focusList.forEach(focus => {
        let matches = allEx.filter(ex => workoutMatchesFocus(ex, focus) && (!ex.minP || ex.minP <= effectiveMinPlayers));
        if (matches.length === 0) matches = allEx.filter(ex => workoutMatchesFocus(ex, focus));

        const unusedMatches = matches.filter(ex => ex.id == null || !usedIds.has(ex.id));
        const pool = unusedMatches.length > 0 ? unusedMatches : matches;

        if (pool.length > 0) {
            const chosen = pool[Math.floor(Math.random() * pool.length)];
            selectedExercises.push({ ...chosen, customTime: timePerFocus, roleTitle: `Fokus: ${focus}` });
            if (chosen.id != null) usedIds.add(chosen.id);
        }
    });

    let html = `<p><strong>Passets längd:</strong> ${totalDuration} min | <strong>Spelform:</strong> ${format} | <strong>Underlag:</strong> ${ctx.summaryText}</p><hr style="margin:0.5rem 0">`;

    selectedExercises.forEach((ex, index) => {
        html += `
            <div style="margin-bottom:1rem; padding-bottom:0.5rem; border-bottom:1px solid #f1f3f5;">
                <span style="font-size:0.75rem; font-weight:bold; color:#d32f2f;">Del ${index + 1} (${ex.customTime} min) – ${ex.roleTitle}</span><br>
                <strong>${ex.name}</strong> <span style="font-size:0.75rem; color:#6c757d">[${ex.format || format}]</span><br>
                <span style="font-size:0.85rem;color:#6c757d">${ex.desc}</span>
                <div style="font-size:0.75rem; margin-top:0.3rem;"><a href="${ex.sourceUrl}" target="_blank" style="color:#1976d2; font-weight:600; text-decoration:none;">🔗 Visa övning ↗</a></div>
            </div>
        `;
    });

    document.getElementById('workout-content').innerHTML = html;
    document.getElementById('workout-result').style.display = 'block';
};

function findMatchingExercise(allEx, rawName) {
    const query = normalizeMatchText(rawName);
    if (!query) return null;

    const exact = allEx.find(ex => normalizeMatchText(ex.name) === query);
    if (exact) return exact;

    return allEx.find(ex => {
        const exName = normalizeMatchText(ex.name);
        return exName.length >= 4 && (exName.includes(query) || query.includes(exName));
    }) || null;
}

function renderAIWorkoutPlan(plan, modeLabel = "AI-upplägg") {
    const resultBox = document.getElementById("workout-result");
    const contentBox = document.getElementById("workout-content");
    const reasoningEl = document.getElementById("ai-workout-reasoning");
    const resetBtn = document.getElementById("ai-workout-reset-btn");

    if (!plan || !Array.isArray(plan.blocks)) {
        if (reasoningEl) {
            reasoningEl.style.display = "none";
            reasoningEl.innerHTML = "";
        }
        if (resetBtn) resetBtn.style.display = "none";
        return;
    }

    if (resetBtn) resetBtn.style.display = "inline-block";

    if (reasoningEl) {
        if (plan.reasoning) {
            reasoningEl.style.display = "block";
            reasoningEl.innerHTML = `<strong>AI:s motivering (${modeLabel}):</strong> ${plan.reasoning}`;
        } else {
            reasoningEl.style.display = "none";
        }
    }

    if (!resultBox || !contentBox) return;

    const overview = plan.sessionOverview || {};
    const ctx = getSessionSizingContext();
    const totalMin = overview.totalMinutes || parseInt(document.getElementById("gen-duration")?.value || "90", 10);
    const fmt = overview.format || document.getElementById("gen-format")?.value || "7v7";
    const pCount = overview.playerCount || ctx.totalPlayers;
    const coachingFocus = overview.coachingFocus || "";

    const allEx = getAllExercises();

    let html = `<p><strong>Passets längd:</strong> ${totalMin} min | <strong>Spelform:</strong> ${fmt} | <strong>Underlag:</strong> ${ctx.summaryText} (${pCount} st)</p>`;
    if (coachingFocus) {
        html += `<p style="font-size:0.85rem; color:#1e293b; background:#f1f5f9; padding:0.5rem 0.65rem; border-radius:6px; margin-top:0.35rem;"><strong>Coachfokus:</strong> ${coachingFocus}</p>`;
    }
    html += `<hr style="margin:0.5rem 0">`;

    plan.blocks.forEach((blk) => {
        const matchedEx = findMatchingExercise(allEx, blk.exerciseName || blk.title);
        const displayTitle = matchedEx ? matchedEx.name : (blk.exerciseName || blk.title || "Träningsmoment");
        const displayDesc = blk.description || (matchedEx ? matchedEx.desc : "");
        const url = (matchedEx && matchedEx.sourceUrl && matchedEx.sourceUrl !== "#")
            ? matchedEx.sourceUrl
            : (blk.sourceUrl && blk.sourceUrl !== "#" ? blk.sourceUrl : "");

        html += `
            <div style="margin-bottom:1rem; padding-bottom:0.65rem; border-bottom:1px solid #f1f3f5;">
                <span style="font-size:0.75rem; font-weight:bold; color:#d32f2f;">${blk.title || "Del"} (${blk.minutes || 15} min)${blk.phase ? ` – ${blk.phase}` : ""}</span><br>
                <strong>${displayTitle}</strong>
                ${blk.category || blk.focus ? `<span style="font-size:0.75rem; color:#6c757d">[${[blk.category, blk.focus].filter(Boolean).join(" · ")}]</span>` : ""}<br>
                <span style="font-size:0.85rem; color:#334155;">${displayDesc}</span>
                ${blk.levelAndGroupTip ? `<div style="font-size:0.8rem; color:#0f766e; margin-top:0.25rem;">💡 <strong>Nivå &amp; grupp:</strong> ${blk.levelAndGroupTip}</div>` : ""}
                ${typeof renderExercisePitchSvg === "function" ? renderExercisePitchSvg(matchedEx || { name: (typeof blk !== "undefined" && (blk.title || blk.name)) || "Träningsmoment", category: (typeof blk !== "undefined" && (blk.category || blk.title)) || "Teknik", focus: (typeof blk !== "undefined" && (blk.focus || blk.phase)) || "", time: (typeof blk !== "undefined" && (blk.minutes || blk.time)) || 15, desc: (typeof displayDesc !== "undefined" && displayDesc) || "" }) : ""}
                ${url ? `<div style="font-size:0.75rem; margin-top:0.3rem;"><a href="${url}" target="_blank" rel="noopener noreferrer" style="color:#1976d2; font-weight:600; text-decoration:none;">🔗 Visa övning ↗</a></div>` : ""}
            </div>
        `;
    });

    contentBox.innerHTML = html;
    resultBox.style.display = "block";
}

window.handleWorkoutAIAsk = async function() {
    const promptEl = document.getElementById("ai-workout-prompt");
    const statusEl = document.getElementById("ai-workout-status");
    const askBtn = document.getElementById("ai-workout-ask-btn");

    const ctx = getSessionSizingContext();
    if (ctx.totalPlayers === 0) {
        alert("Inga spelare är markerade som närvarande i listan!");
        return;
    }

    const selectedFocuses = Array.from(
        document.querySelectorAll("#generator .session-focus-chk:checked, #generator .ex-focus-chk:checked")
    ).map(chk => chk.value);

    const duration = parseInt(document.getElementById("gen-duration")?.value || "90", 10);
    const format = document.getElementById("gen-format")?.value || "7v7";
    const baseInstruction = (promptEl?.value || "").trim();
    const groupNote = ctx.hasGroups
        ? `Kopplat till ${ctx.summaryText} (minsta gruppstorlek: ${ctx.minGroupSize} spelare).`
        : `Utgår från ${ctx.totalPlayers} närvarande spelare.`;
    const instruction = `${baseInstruction} ${groupNote}`.trim();

    const selectedPlayers = getSelectedTrainingPlayers();
    const exercises = getAllExercises();

    try {
        if (askBtn) askBtn.disabled = true;
        if (statusEl) statusEl.textContent = "Bygger träningspass med AI utifrån spelare, nivåer och övningsbank...";

        const res = await fetch(AI_ENDPOINT, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${await firebase.auth().currentUser.getIdToken()}`
            },
            body: JSON.stringify({
                mode: "workout_plan",
                duration,
                format,
                playerCount: ctx.totalPlayers,
                count: ctx.groupCount,
                groupPlan: lastTrainingGroupPlan,
                focuses: selectedFocuses,
                instruction,
                currentProposal: aiState.workout_plan?.proposal || null,
                players: selectedPlayers.map(rawP => {
                    const p = normalizePlayerScores(rawP);
                    return {
                        id: p.id,
                        name: p.name,
                        avgLevel: parseFloat(getPlayerLevel(p)),
                        weightedIndex: getPlayerWeightedIndex(p),
                        tact: p.tact,
                        tech: p.tech,
                        ment: p.ment,
                        phys: p.phys
                    };
                }),
                exercises
            })
        });

        const rawText = await res.text();
        const data = rawText ? JSON.parse(rawText) : {};
        if (!res.ok || data.error) {
            throw new Error(data.error || `AI-anropet misslyckades (HTTP ${res.status}).`);
        }

        aiState.workout_plan = { proposal: data };
        renderAIWorkoutPlan(data, "AI-upplägg");
        if (statusEl) statusEl.textContent = "Träningspass klart – skriv en följdfråga för att justera eller bolla vidare.";
        if (promptEl) promptEl.value = "";
    } catch (err) {
        if (statusEl) statusEl.textContent = `Fel: ${err.message}`;
    } finally {
        if (askBtn) askBtn.disabled = false;
    }
};

window.createLinkedWorkoutSession = async function() {
    const instruction = (document.getElementById("ai-workout-prompt")?.value || "").trim();
    const user = firebase.auth()?.currentUser;
    if (instruction && user && typeof handleWorkoutAIAsk === "function") {
        await handleWorkoutAIAsk();
    } else if (typeof generateWorkout === "function") {
        generateWorkout();
    }
};

let savedWorkoutsData = loadLocalJson('if_molndal_saved_workouts_v1', []);

function getCurrentWorkoutSnapshot() {
    const contentEl = document.getElementById("workout-content");
    const reasoningEl = document.getElementById("ai-workout-reasoning");
    if (!contentEl || !contentEl.innerHTML.trim()) return null;

    const checkedBoxes = Array.from(document.querySelectorAll(".workout-att-chk:checked"));
    const checkedIds = checkedBoxes
        .map(cb => parseInt(cb.getAttribute("data-player-id"), 10))
        .filter(id => !Number.isNaN(id));

    const allPlayers = Array.isArray(playersData) ? playersData : [];
    const attendees = allPlayers
        .filter(p => checkedIds.includes(p.id))
        .map(p => ({ id: p.id, name: p.name }));

    return {
        id: "workout_" + Date.now(),
        date: new Date().toISOString().slice(0, 10),
        format: document.getElementById("gen-format")?.value || "7v7",
        duration: parseInt(document.getElementById("gen-duration")?.value || "90", 10),
        playerCount: attendees.length || checkedBoxes.length,
        players: attendees,
        reasoning: reasoningEl ? reasoningEl.innerHTML : "",
        html: contentEl.innerHTML
    };
}

window.saveWorkoutWithDate = function() {
    const snapshot = getCurrentWorkoutSnapshot();
    if (!snapshot) {
        alert("Skapa eller öppna ett träningspass först innan du sparar.");
        return;
    }

    const chosenDate = prompt("Ange datum för träningspasset (ÅÅÅÅ-MM-DD):", snapshot.date);
    if (chosenDate === null) return;

    const trimmedDate = chosenDate.trim();
    if (trimmedDate) {
        snapshot.date = trimmedDate;
    }

    if (!Array.isArray(savedWorkoutsData)) {
        savedWorkoutsData = [];
    }

    savedWorkoutsData.unshift(snapshot);
    syncAllToCloud();
    renderSavedWorkoutsList();
    alert(`Träningspasset (${snapshot.date}) sparades med ${snapshot.playerCount} spelare.`);
};

window.renderSavedWorkoutsList = function() {
    const container = document.getElementById("archive-workouts-list");
    if (!container) return;

    const query = (document.getElementById("archive-search")?.value || "").trim().toLowerCase();
    const dateFilter = (document.getElementById("archive-date-filter")?.value || "").trim();

    const filtered = (Array.isArray(savedWorkoutsData) ? savedWorkoutsData : []).filter(item => {
        if (dateFilter && item.date !== dateFilter) return false;
        if (!query) return true;
        const playerNames = Array.isArray(item.players) ? item.players.map(p => p.name).join(" ") : "";
        const haystack = `${item.date || ""} ${item.format || ""} ${item.duration || ""} ${playerNames} ${item.html || ""}`.toLowerCase();
        return haystack.includes(query);
    });

    if (filtered.length === 0) {
        container.innerHTML = `<p style="font-size:0.85rem; color:#6c757d; margin:0;">Inga sparade träningspass matchar filtret.</p>`;
        return;
    }

    container.innerHTML = filtered.map((item) => {
        const realIdx = savedWorkoutsData.findIndex(x => x.id === item.id);
        const playerList = Array.isArray(item.players) ? item.players.filter(p => p && p.name) : [];
        const playersHtml = playerList.length > 0
            ? `<div style="font-size:0.78rem; color:#475569; margin-top:0.25rem;"><strong>Spelare (${playerList.length}):</strong> ${playerList.map(p => p.name).join(", ")}</div>`
            : "";

        return `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:0.6rem; padding:0.6rem 0.75rem; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; margin-bottom:0.5rem; flex-wrap:wrap;">
                <div style="font-size:0.85rem; flex:1; min-width:200px;">
                    <div><strong>${item.date}</strong> · <span style="color:#1976d2; font-weight:600;">${item.format}</span> · ${item.duration} min · ${item.playerCount} spelare</div>
                    ${playersHtml}
                </div>
                <div style="display:flex; gap:0.4rem;">
                    <button type="button" class="btn" style="width:auto; margin-top:0; padding:0.3rem 0.65rem; font-size:0.78rem; background:#1976d2; color:#fff; border:none;" onclick="loadSavedWorkout(${realIdx})">Öppna &amp; återanvänd</button>
                    <button type="button" class="btn btn-danger" style="padding:0.3rem 0.55rem; font-size:0.78rem;" onclick="deleteSavedWorkout(${realIdx})">Ta bort</button>
                </div>
            </div>
        `;
    }).join("");
};

window.loadSavedWorkout = function(index) {
    const item = savedWorkoutsData[index];
    if (!item) return;

    const resultBox = document.getElementById("workout-result");
    const contentBox = document.getElementById("workout-content");
    const reasoningEl = document.getElementById("ai-workout-reasoning");
    const resetBtn = document.getElementById("ai-workout-reset-btn");

    if (Array.isArray(item.players) && item.players.length > 0) {
        const savedIds = new Set(item.players.map(p => p.id).filter(id => id != null));
        const savedNames = new Set(item.players.map(p => String(p.name || "").trim().toLowerCase()).filter(Boolean));
        const byId = new Map((Array.isArray(playersData) ? playersData : []).map(p => [p.id, p]));

        document.querySelectorAll(".workout-att-chk").forEach(chk => {
            const pid = parseInt(chk.getAttribute("data-player-id"), 10);
            const playerObj = byId.get(pid);
            const nameMatch = playerObj && savedNames.has(String(playerObj.name || "").trim().toLowerCase());
            chk.checked = savedIds.has(pid) || Boolean(nameMatch);
            if (typeof updateAttendanceRowStyle === "function" && !Number.isNaN(pid)) {
                updateAttendanceRowStyle(pid);
            }
        });
    }

    if (contentBox) contentBox.innerHTML = item.html;
    if (reasoningEl) {
        if (item.reasoning) {
            reasoningEl.innerHTML = item.reasoning;
            reasoningEl.style.display = "block";
        } else {
            reasoningEl.style.display = "none";
        }
    }
    if (resetBtn && item.reasoning) resetBtn.style.display = "inline-block";
    if (resultBox) resultBox.style.display = "block";

    switchTab('generator', null);
    resultBox?.scrollIntoView({ behavior: "smooth", block: "start" });
};

window.deleteSavedWorkout = function(index) {
    if (!confirm("Ta bort detta sparade träningspass?")) return;
    savedWorkoutsData.splice(index, 1);
    syncAllToCloud();
    renderSavedWorkoutsList();
};

window.exportWorkoutSnapshot = function() {
    const cardElement = document.getElementById("workout-result");
    if (!cardElement || cardElement.style.display === "none") {
        alert("Skapa ett träningspass först.");
        return;
    }

    const dateStr = new Date().toISOString().slice(0, 10);
    html2canvas(cardElement, { scale: 2, useCORS: true }).then(canvas => {
        shareOrDownloadCanvas(
            canvas,
            `traningspass-if-molndal-${dateStr}.png`,
            `Träningspass ${dateStr}`,
            `Träningspass för IF Mölndal P-2015 (${dateStr})`
        );
    }).catch(() => {
        alert("Kunde inte skapa bilden av träningspasset.");
    });
};

let currentGeneratedGroups = [];

window.sendGroupToMatch = function(groupIndex) {
    const group = currentGeneratedGroups[groupIndex];
    if (!group || group.length === 0) return;

    const built = buildTeamWithFormation(group, "7v7-231");
    const newSlots = {};
    built.slots.forEach(s => {
        newSlots[s.slotKey] = {
            posName: s.posName,
            role: s.role,
            coord: s.coord,
            playerId: s.playerId || null
        };
    });

    const newBench = {};
    built.bench.forEach(p => {
        if (p && p.id != null) newBench[p.id] = true;
    });

    matchPlacedSlots = newSlots;
    matchBenchPlayers = newBench;
    saveMatchPlacedSlotsToStorage();
    renderMatchUI();

    const matchItem = document.querySelector('.nav-item[data-tab="match"]');
    if (matchItem) switchTab('match', matchItem);
    alert(`Grupp ${groupIndex + 1} har skickats till Lag/Match-fliken (${group.length} spelare utplacerade efter profil/position)!`);
};
(function () {
    const LEVEL_ROLE_FILTER_KEY = "if_molndal_levels_role_filter_v1";
    const ALLOWED_POSITIONS = ["MV", "VB", "CB", "HB", "VM", "MM", "HM", "VY", "HY", "Anfallare"];

    const ROLE_CRITERIA = {
        outfield: {
            label: "Utespelare",
            tact: {
                title: "Taktik (Utespelare)",
                levels: {
                    1: "Grundläggande placering; behöver tydlig styrning i speluppbyggnad och försvar.",
                    2: "Förstår enkel spelyta och press; tappar ibland position vid bollförlust.",
                    3: "Håller god position i lagdelen, hittar spelvinklar och växlar mellan anfall/försvar.",
                    4: "Läser spelet i förväg, skapar ytor åt medspelare och styr press/omställning.",
                    5: "Mycket stark spelförståelse; driver tempo, ytor och kollektiva lösningar i match."
                }
            },
            tech: {
                title: "Teknik (Utespelare)",
                levels: {
                    1: "Enkel bollkontroll; behöver mer precision i passningar och mottagningar under press.",
                    2: "Grundläggande passning och mottagning fungerar i lugnt tempo; ojämn svagare fot.",
                    3: "Trygg förstatouch och rena passningar på marken i normalt 7v7-tempo.",
                    4: "Säker bollbehandling i fart, bra förstatouch i rörelse och användbar svagare fot.",
                    5: "Hög teknisk nivå under tidspress; svårläst i 1v1, passningar och mottagningar."
                }
            },
            ment: {
                title: "Mentalitet (Utespelare)",
                levels: {
                    1: "Blir lätt osäker vid misstag eller press; behöver mycket pepp och trygghet.",
                    2: "Visar god vilja men kan tappa fokus efter motgång eller långa perioder utan boll.",
                    3: "Stabil inställning, lyssnar på coaching och fortsätter jobba genom matchen.",
                    4: "Hög arbetsmoral, tar ansvar i svåra lägen och studsar snabbt tillbaka vid misstag.",
                    5: "Pådrivare och föredöme; behåller lugn, mod och fokus även i jämna matcher."
                }
            },
            phys: {
                title: "Fysik (Utespelare)",
                levels: {
                    1: "Begränsad uthållighet eller koordination; blir snabbt trött i högre tempo.",
                    2: "Klarar grundtempo men tappar ork eller balans mot slutet av perioder.",
                    3: "Jämn kondition, rörlighet och kroppskontroll för hela matchtiden.",
                    4: "God löpstyrka, acceleration och balans i närkamper och riktningsförändringar.",
                    5: "Mycket stark motorik, uthållighet och spänst; orkar hålla högt tempo hela vägen."
                }
            }
        },
        goalkeeper: {
            label: "Målvakt (MV)",
            tact: {
                title: "Taktik & Positionering (MV)",
                levels: {
                    1: "Står ofta för långt fram eller bak; behöver tydlig hjälp med vinkel och placering.",
                    2: "Grundläggande vinkel mot boll men tappar orientering vid sidledsspel eller inspel.",
                    3: "Justerar vinkel efter bollens läge och skannar ytan bakom egen backlinje.",
                    4: "Läser anfallens riktning tidigt, styr backlinjen i spelet och positionerar smart.",
                    5: "Mycket stark matchläsning; styr försvarsspelet och förutser inspel/djupledsbollar."
                }
            },
            tech: {
                title: "Teknik & Igångsättning (MV)",
                levels: {
                    1: "Grundläggande grepp; behöver träning på säkert inspel/kast och kontroll av retur.",
                    2: "Tar enklare skott men släpper ibland returer eller har ojämn precision i utspel.",
                    3: "Säkert grundgrepp och kontrollerade utspel med hand eller fot till rätt medspelare.",
                    4: "Stabilt skottstopp, styr returer bort från farlig yta och slår precisa uppspel.",
                    5: "Hög nivå i både räddningsteknik och spel med fötterna/händerna under press."
                }
            },
            ment: {
                title: "Mentalitet & Kommunikation (MV)",
                levels: {
                    1: "Tyst i målet och blir lätt påverkad av insläppta mål; behöver trygg stöttning.",
                    2: "Viss kommunikation; kan bli stressad vid inlägg, hörnor eller snabba omställningar.",
                    3: "Tydlig i enkla signaler, återhämtar sig efter misstag och håller fokus i målet.",
                    4: "Starkt mod i straffområdet och vid frilägen; kommunicerar lugnt och tydligt.",
                    5: "Självklar ledare bakifrån; orubbligt fokus, mod i närkamper och snabb nollställning."
                }
            },
            phys: {
                title: "Fysik & Explosivitet (MV)",
                levels: {
                    1: "Långsammare sidledsförflyttning och reaktion; behöver mer balans och spänst.",
                    2: "Klarar grundrörelser men tappar snabbhet i sidled eller vid upprepade aktioner.",
                    3: "God balans, vighet och fotarbete för sidledsförflyttningar och låga/höga räddningar.",
                    4: "Snabb reaktionsförmåga, god spänst och explosivitet i korta förflyttningar.",
                    5: "Mycket stark explosivitet, vighet och uthållighet för krävande matchsituationer."
                }
            }
        }
    };

    function getPlayerPositionsList(player) {
        if (!player || typeof player !== "object") return [];
        const list = [];
        if (player.position) list.push(String(player.position).trim());
        if (Array.isArray(player.preferredPositions)) {
            player.preferredPositions.forEach((pos) => {
                const clean = String(pos || "").trim();
                if (clean && !list.includes(clean)) list.push(clean);
            });
        }
        return list;
    }

    function isGoalkeeperPlayer(player) {
        const positions = getPlayerPositionsList(player);
        return positions.some((p) => p.toUpperCase() === "MV" || p.toLowerCase().includes("målvakt"));
    }

    function formatPositionsBadgeHtml(player) {
        const positions = getPlayerPositionsList(player);
        const isGk = isGoalkeeperPlayer(player);

        if (!positions.length) {
            return `<span style="display:inline-block; font-size:0.72rem; padding:0.15rem 0.45rem; border-radius:999px; background:#fef3c7; color:#92400e; font-weight:600; margin-left:0.35rem;">Position saknas</span>`;
        }

        const primary = positions[0];
        const extras = positions.slice(1);
        const badgeBg = isGk ? "#dbeafe" : "#f1f5f9";
        const badgeColor = isGk ? "#1d4ed8" : "#334155";
        const roleTag = isGk ? "MV" : "Utespelare";

        return `
            <span style="display:inline-flex; align-items:center; gap:0.25rem; flex-wrap:wrap; margin-left:0.35rem; vertical-align:middle;">
                <span style="font-size:0.72rem; padding:0.15rem 0.5rem; border-radius:999px; background:${badgeBg}; color:${badgeColor}; font-weight:700;">${primary}</span>
                ${extras.length ? `<span style="font-size:0.7rem; color:#64748b;">(${extras.join(", ")})</span>` : ""}
                <span style="font-size:0.68rem; color:#64748b; border:1px solid #cbd5e1; border-radius:999px; padding:0.05rem 0.4rem;">${roleTag}</span>
            </span>
        `;
    }

    function getPlayersSource() {
        try {
            if (typeof playersData !== "undefined" && Array.isArray(playersData) && playersData.length > 0) {
                window.playersData = playersData;
                return playersData;
            }
        } catch (_) {}
        if (Array.isArray(window.playersData) && window.playersData.length > 0) return window.playersData;
        try {
            if (typeof defaultPlayers !== "undefined" && Array.isArray(defaultPlayers) && defaultPlayers.length > 0) {
                window.defaultPlayers = defaultPlayers;
                return defaultPlayers;
            }
        } catch (_) {}
        if (Array.isArray(window.defaultPlayers) && window.defaultPlayers.length > 0) return window.defaultPlayers;
        try {
            const raw = localStorage.getItem("if_molndal_players_v7");
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) return parsed;
            }
        } catch (_) {}
        return Array.isArray(window.playersData) ? window.playersData : [];
    }

    function persistPlayerPosition(player, newPos) {
        if (!player || !newPos) return;
        const cleanPos = String(newPos).trim();
        player.position = cleanPos;

        const pref = Array.isArray(player.preferredPositions) ? [...player.preferredPositions] : [];
        if (!pref.includes(cleanPos)) {
            pref.unshift(cleanPos);
        }
        player.preferredPositions = pref;

        try {
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (!k) continue;
                const raw = localStorage.getItem(k);
                if (!raw || (!raw.includes(String(player.name || "")) && !raw.includes(String(player.id || "")))) continue;
                try {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed)) {
                        let changed = false;
                        parsed.forEach((item) => {
                            if (item && typeof item === "object" && (String(item.id) === String(player.id) || (player.name && item.name === player.name))) {
                                item.position = cleanPos;
                                item.preferredPositions = pref;
                                changed = true;
                            }
                        });
                        if (changed) localStorage.setItem(k, JSON.stringify(parsed));
                    }
                } catch (_) {}
            }
        } catch (_) {}

        if (typeof window.syncAllToCloud === "function") {
            try { window.syncAllToCloud(); } catch (_) {}
        }
    }

    function resolveAllPlayersForLevels() {
    try { if (typeof playersData !== "undefined" && Array.isArray(playersData) && playersData.length) return playersData; } catch (_) {}
    if (Array.isArray(window.playersData) && window.playersData.length) return window.playersData;
    try { if (typeof defaultPlayers !== "undefined" && Array.isArray(defaultPlayers) && defaultPlayers.length) return defaultPlayers; } catch (_) {}
    if (Array.isArray(window.defaultPlayers) && window.defaultPlayers.length) return window.defaultPlayers;
    try {
        const raw = localStorage.getItem("if_molndal_players_v7");
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length) return parsed;
        }
    } catch (_) {}
    return [];
}

function isPlayerGoalkeeper(player) {
    if (!player || typeof player !== "object") return false;
    try { if (typeof isGoalkeeperPlayer === "function" && isGoalkeeperPlayer.name !== "isPlayerGoalkeeper") return isGoalkeeperPlayer(player); } catch (_) {}
    const pos = String(player.position || "").trim().toUpperCase();
    if (pos === "MV" || pos === "GK" || pos.includes("MÅLVAKT") || pos.includes("MALVAKT")) return true;
    const prefs = Array.isArray(player.preferredPositions) ? player.preferredPositions : [];
    return prefs.some((x) => {
        const u = String(x || "").trim().toUpperCase();
        return u === "MV" || u === "GK" || u.includes("MÅLVAKT") || u.includes("MALVAKT");
    });
}

function updateRoleCountsSummary() {
    const bar = document.getElementById("levels-role-toolbar");
    if (!bar) return;

    const players = resolveAllPlayersForLevels();
    const totalCount = players.length;
    const gkPlayers = players.filter((p) => isPlayerGoalkeeper(p));
    const gkCount = gkPlayers.length;
    const outfieldCount = Math.max(0, totalCount - gkCount);

    const allBtn = bar.querySelector('[data-role-filter="all"]');
    const outBtn = bar.querySelector('[data-role-filter="outfield"]');
    const gkBtn = bar.querySelector('[data-role-filter="goalkeeper"]');

    if (allBtn) allBtn.textContent = `Alla (${totalCount})`;
    if (outBtn) outBtn.textContent = `Utespelare (${outfieldCount})`;
    if (gkBtn) gkBtn.textContent = `Målvakt (MV) (${gkCount})`;

    const critOutBtn = document.getElementById("criteria-mode-outfield");
    const critGkBtn = document.getElementById("criteria-mode-goalkeeper");
    if (critOutBtn) critOutBtn.textContent = `Utespelare (${outfieldCount})`;
    if (critGkBtn) critGkBtn.textContent = `Målvakt (MV) (${gkCount})`;

    let linkInfo = document.getElementById("levels-role-link-summary");
    if (!linkInfo) {
        linkInfo = document.createElement("div");
        linkInfo.id = "levels-role-link-summary";
        linkInfo.style.cssText = "width:100%; font-size:0.78rem; color:#334155; background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; padding:0.45rem 0.7rem;";
        const criteriaBox = document.getElementById("levels-role-criteria-box");
        if (criteriaBox) {
            criteriaBox.insertAdjacentElement("beforebegin", linkInfo);
        } else {
            bar.appendChild(linkInfo);
        }
    }
    const gkNames = gkPlayers.map((p) => p.name).filter(Boolean);
    const gkText = gkNames.length > 0 ? gkNames.join(", ") : "Ingen spelare markerad som MV ännu";
    linkInfo.innerHTML = `<strong>Truppkoppling:</strong> Totalt <strong>${totalCount}</strong> spelare · <strong>${outfieldCount}</strong> utespelare · <strong>${gkCount}</strong> målvakt (MV) <em>(${gkText})</em>.`;
}

function setCriteriaMode(mode) {
    const normalized = mode === "goalkeeper" ? "goalkeeper" : "outfield";
    try { localStorage.setItem("if_molndal_criteria_mode", normalized); } catch (_) {}
    renderCriteriaCards(normalized);
    updateRoleCountsSummary();
    const outBtn = document.getElementById("criteria-mode-outfield");
    const gkBtn = document.getElementById("criteria-mode-goalkeeper");
    if (outBtn && gkBtn) {
        const isGk = normalized === "goalkeeper";
        outBtn.style.background = !isGk ? "#0f766e" : "#fff";
        outBtn.style.color = !isGk ? "#fff" : "#0f172a";
        outBtn.style.borderColor = !isGk ? "#0f766e" : "#cbd5e1";
        gkBtn.style.background = isGk ? "#1d4ed8" : "#fff";
        gkBtn.style.color = isGk ? "#fff" : "#0f172a";
        gkBtn.style.borderColor = isGk ? "#1d4ed8" : "#cbd5e1";
    }
}

    function ensureLevelsToolbar() {
        const levelsTab = document.getElementById("levels");
        if (!levelsTab) return null;

        let bar = document.getElementById("levels-role-toolbar");
        if (bar) {
            updateRoleCountsSummary();
            return bar;
        }

        bar = document.createElement("div");
        bar.id = "levels-role-toolbar";
        bar.style.cssText = "display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:0.75rem; margin:0.75rem 0 1rem; padding:0.75rem 0.9rem; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px;";

        const savedFilter = localStorage.getItem(LEVEL_ROLE_FILTER_KEY) || "all";

        bar.innerHTML = `
            <div style="display:flex; align-items:center; gap:0.4rem; flex-wrap:wrap;">
                <strong style="font-size:0.85rem; color:#0f172a; margin-right:0.25rem;">Visa i gradering:</strong>
                <button type="button" data-role-filter="all" class="levels-role-btn" style="padding:0.35rem 0.7rem; border-radius:8px; border:1px solid #cbd5e1; background:#fff; color:#0f172a; font-size:0.8rem; font-weight:600; cursor:pointer;">Alla</button>
                <button type="button" data-role-filter="outfield" class="levels-role-btn" style="padding:0.35rem 0.7rem; border-radius:8px; border:1px solid #cbd5e1; background:#fff; color:#0f172a; font-size:0.8rem; font-weight:600; cursor:pointer;">Utespelare</button>
                <button type="button" data-role-filter="goalkeeper" class="levels-role-btn" style="padding:0.35rem 0.7rem; border-radius:8px; border:1px solid #cbd5e1; background:#fff; color:#0f172a; font-size:0.8rem; font-weight:600; cursor:pointer;">Målvakt (MV)</button>
                <span id="levels-missing-pos-info" style="display:none; font-size:0.74rem; padding:0.2rem 0.55rem; border-radius:999px; background:#fef3c7; color:#92400e; font-weight:600;"></span>
            </div>
            <div style="display:flex; align-items:center; gap:0.45rem; flex-wrap:wrap;">
                <span style="font-size:0.82rem; color:#475569; font-weight:600;">Kriterier för:</span>
                <button type="button" id="criteria-mode-outfield" style="padding:0.35rem 0.7rem; border-radius:8px; border:1px solid #0f766e; background:#0f766e; color:#fff; font-size:0.8rem; font-weight:600; cursor:pointer;">Utespelare</button>
                <button type="button" id="criteria-mode-goalkeeper" style="padding:0.35rem 0.7rem; border-radius:8px; border:1px solid #cbd5e1; background:#fff; color:#0f172a; font-size:0.8rem; font-weight:600; cursor:pointer;">Målvakt (MV)</button>
            </div>
            <div id="levels-role-criteria-box" style="width:100%; margin-top:0.25rem; padding-top:0.65rem; border-top:1px solid #e2e8f0; display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:0.6rem;"></div>
        `;

        const firstChild = levelsTab.firstElementChild;
        if (firstChild) {
            firstChild.insertAdjacentElement("afterend", bar);
        } else {
            levelsTab.prepend(bar);
        }

        bar.querySelectorAll(".levels-role-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                const mode = btn.getAttribute("data-role-filter") || "all";
                localStorage.setItem(LEVEL_ROLE_FILTER_KEY, mode);
                applyRoleFilterToRows();
                updateToolbarStyles();
                if (mode === "goalkeeper") {
                    setCriteriaMode("goalkeeper");
                } else if (mode === "outfield") {
                    setCriteriaMode("outfield");
                }
            });
        });

        const outBtn = bar.querySelector("#criteria-mode-outfield");
        const gkBtn = bar.querySelector("#criteria-mode-goalkeeper");

        outBtn.addEventListener("click", () => setCriteriaMode("outfield"));
        gkBtn.addEventListener("click", () => setCriteriaMode("goalkeeper"));

        function updateToolbarStyles() {
            const active = localStorage.getItem(LEVEL_ROLE_FILTER_KEY) || "all";
            bar.querySelectorAll(".levels-role-btn").forEach((btn) => {
                const isActive = btn.getAttribute("data-role-filter") === active;
                btn.style.background = isActive ? "#0f172a" : "#fff";
                btn.style.color = isActive ? "#fff" : "#0f172a";
                btn.style.borderColor = isActive ? "#0f172a" : "#cbd5e1";
            });
        }

        setCriteriaMode(savedFilter === "goalkeeper" ? "goalkeeper" : "outfield");
        updateToolbarStyles();
        updateRoleCountsSummary();

        return bar;
    }

    function renderCriteriaCards(mode) {
        const box = document.getElementById("levels-role-criteria-box");
        if (!box) return;
        const set = ROLE_CRITERIA[mode] || ROLE_CRITERIA.outfield;
        const keys = ["tact", "tech", "ment", "phys"];

        box.innerHTML = keys.map((key) => {
            const item = set[key];
            const rowsHtml = [1, 2, 3, 4, 5].map((lvl) => `
                <div style="font-size:0.74rem; line-height:1.35; margin-bottom:0.22rem;">
                    <strong>Nivå ${lvl}:</strong> <span style="color:#334155;">${item.levels[lvl]}</span>
                </div>
            `).join("");

            return `
                <div style="background:#fff; border:1px solid #e2e8f0; border-radius:8px; padding:0.55rem 0.65rem;">
                    <div style="font-size:0.8rem; font-weight:700; color:#0f172a; margin-bottom:0.35rem;">${item.title}</div>
                    ${rowsHtml}
                </div>
            `;
        }).join("");
    }

    function buildPositionQuickSelect(player, row) {
        const select = document.createElement("select");
        select.className = "levels-quick-pos-select";
        select.title = "Ändra primär position";
        select.style.cssText = "margin-left:0.35rem; padding:0.12rem 0.35rem; font-size:0.72rem; border-radius:6px; border:1px solid #cbd5e1; background:#fff; color:#0f172a; cursor:pointer;";

        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "Position...";
        select.appendChild(placeholder);

        const currentPos = String(player.position || "").trim();
        ALLOWED_POSITIONS.forEach((pos) => {
            const opt = document.createElement("option");
            opt.value = pos;
            opt.textContent = pos;
            if (pos.toUpperCase() === currentPos.toUpperCase()) {
                opt.selected = true;
            }
            select.appendChild(opt);
        });

        select.addEventListener("change", () => {
            if (!select.value) return;
            persistPlayerPosition(player, select.value);
            row.setAttribute("data-is-goalkeeper", isGoalkeeperPlayer(player) ? "1" : "0");
            const badgeHolder = row.querySelector(".levels-position-badge");
            if (badgeHolder) {
                badgeHolder.innerHTML = formatPositionsBadgeHtml(player);
            }
            updateRoleCountsSummary();
            applyRoleFilterToRows();
        });

        return select;
    }

    let isEnrichingLevelsRows = false;
    let levelsObserver = null;

    function enrichAndFilterLevelsRows() {
        if (isEnrichingLevelsRows) return;
        isEnrichingLevelsRows = true;
        if (levelsObserver) levelsObserver.disconnect();
        try {
            const levelsTab = document.getElementById("levels");
            if (!levelsTab) return;

            ensureLevelsToolbar();
            const players = getPlayersSource();
            const byId = new Map(players.map((p) => [String(p.id), p]));
            const byName = new Map(players.map((p) => [String(p.name || "").trim().toLowerCase(), p]));

            levelsTab.querySelectorAll("tbody tr, .level-player-row, [data-player-id]").forEach((row) => {
                if (row.closest("#levels-role-toolbar")) return;

                let player = null;
                const pid = row.getAttribute("data-player-id") || row.dataset?.playerId;
                if (pid && byId.has(String(pid))) {
                    player = byId.get(String(pid));
                } else {
                    const text = (row.textContent || "").toLowerCase();
                    for (const [nameKey, pObj] of byName.entries()) {
                        if (nameKey && text.includes(nameKey)) {
                            player = pObj;
                            break;
                        }
                    }
                }

                if (!player) return;

                const isGkRow = isGoalkeeperPlayer(player);
                row.setAttribute("data-is-goalkeeper", isGkRow ? "1" : "0");
                row.style.borderLeft = isGkRow ? "3px solid #1d4ed8" : "";
                row.style.backgroundColor = isGkRow ? "#eff6ff" : "";

                const nameCell = row.querySelector("td:first-child, .player-name, strong");
                if (nameCell) {
                    let badgeHolder = row.querySelector(".levels-position-badge");
                    if (!badgeHolder) {
                        badgeHolder = document.createElement("span");
                        badgeHolder.className = "levels-position-badge";
                        nameCell.appendChild(badgeHolder);
                    }
                    badgeHolder.innerHTML = formatPositionsBadgeHtml(player);

                    if (!row.querySelector(".levels-quick-pos-select")) {
                        nameCell.appendChild(buildPositionQuickSelect(player, row));
                    }
                }
            });

            updateRoleCountsSummary();
            applyRoleFilterToRows();
        } finally {
            isEnrichingLevelsRows = false;
            const lvTab = document.getElementById("levels");
            if (lvTab && typeof MutationObserver !== "undefined") {
                if (!levelsObserver) {
                    levelsObserver = new MutationObserver(() => enrichAndFilterLevelsRows());
                }
                levelsObserver.observe(lvTab, { childList: true, subtree: true });
            }
        }
    }

    function applyRoleFilterToRows() {
        const levelsTab = document.getElementById("levels");
        if (!levelsTab) return;
        const filter = localStorage.getItem(LEVEL_ROLE_FILTER_KEY) || "all";

        levelsTab.querySelectorAll("[data-is-goalkeeper]").forEach((row) => {
            const isGk = row.getAttribute("data-is-goalkeeper") === "1";
            let show = true;
            if (filter === "goalkeeper") show = isGk;
            if (filter === "outfield") show = !isGk;
            row.style.display = show ? "" : "none";
            if (show) window._lvVis = (window._lvVis || 0) + 1;
            window._lvTot = (window._lvTot || 0) + 1;
        });
        const li = document.getElementById("levels-role-link-summary");
        if (li) { const lm = { all: "Alla", outfield: "Utespelare", goalkeeper: "Målvakt (MV)" }; let st = document.getElementById("levels-filter-visible-status"); if (!st) { st = document.createElement("span"); st.id = "levels-filter-visible-status"; st.style.cssText = "margin-left:0.5rem;font-weight:600;color:#0f172a;"; li.appendChild(st); } st.textContent = ` · Visar nu: ${window._lvVis || 0} av ${window._lvTot || 0} rader (${lm[filter] || "Alla"})`; }
        window._lvVis = 0; window._lvTot = 0;
    }

    window.initLevelsRoleEnhancements = enrichAndFilterLevelsRows;

    document.addEventListener("DOMContentLoaded", () => {
        enrichAndFilterLevelsRows();
});
})();

