const fs = require("fs");
const path = require("path");
const vm = require("vm");

const targetPath = path.resolve(__dirname, "exercises.js");
const backupPath = path.resolve(__dirname, "exercises.backup.js");

const rawCode = fs.readFileSync(targetPath, "utf8");
fs.writeFileSync(backupPath, rawCode, "utf8");

// Läs in `const exercises = [...]` säkert i en sandbox
const sandbox = {};
const executableCode = rawCode.replace(/\bconst\s+exercises\s*=/, "var exercises =");
vm.runInNewContext(executableCode, sandbox);

if (!Array.isArray(sandbox.exercises)) {
    throw new Error("Kunde inte läsa arrayen `exercises` från exercises.js");
}

function buildDescription(ex) {
    const name = (ex.name || "").trim();
    const text = `${name} ${ex.id || ""}`.toLowerCase();
    const cat = ex.category || "Teknik";
    const focus = ex.focus || "Uppspel & Ytor";
    const fmt = ex.format || "7v7";
    const mins = ex.time || 15;

    let setup = `Yta anpassad för ${fmt} (${mins} min). Dela upp gruppen i mindre stationer med tydliga roller och snabb rotation så alla får många bollkontakter.`;
    let coaching = "Håll blicken upp före mottagning, spela med rätt fart och kommunicera tydligt.";

    if (cat === "Målvakt" || focus === "Målvakt" || /målvakt|räddning|boxning/.test(text)) {
        setup = `Målvaktsstation vid mål/straffområde (${mins} min) med hög rotation mellan avslutare/passare och målvakt.`;
        coaching = "Bra grundställning och fotarbete före skott/inlägg, styr returerna ut mot kanterna och var snabb i omställningen.";
    } else if (cat === "Uppvärmning" || /kull|stafett|svansleken|trafikljus|fånga|kurragömma|spegeln|följ/.test(text)) {
        setup = `Lek- och rörlighetsuppvärmning på avgränsad yta (${mins} min) med högt tempo och korta omgångar där alla är aktiva.`;
        coaching = "Ha huvudet uppe för att undvika krockar, jobba med mjuka fötter/balans och behåll kontroll på bollen i fart.";
    } else if (cat === "Fysik" || /acceleration|bromsning|snabbhet|reaktion|studsa|kägelbana|hinner/.test(text)) {
        setup = `Fys- och koordinationsupplägg (${mins} min) med korta arbetsintervaller och aktiv vila mellan omgångarna.`;
        coaching = "Explosiv start med korta första steg, balanserad inbromsning och god hållning genom hela rörelsen.";
    } else if (/rondo|4v1|4v2|5v2|3v1|7v3/.test(text)) {
        setup = `Rondo/kvadratspel (${mins} min) med yttre spelare som skapar bredd och djup samt försvarare som pressar tillsammans; byt roller vid bollförlust eller efter antal passningar.`;
        coaching = "Öppna upp kroppen i mottagningen, spela på rätt fot och hitta passningar mellan motståndarna.";
    } else if (/1v1|2v1|dribbling|fint|bollskydd|vändning|vända/.test(text)) {
        setup = `Duell- och dribblingsövning (${mins} min) på avgränsad yta/korridor med tydlig start och snabb rotation efter varje duell.`;
        coaching = "Utmana med fart och riktningsförändring, skydda bollen med kroppen och avsluta aktionen beslutsamt.";
    } else if (focus === "Avslut" || /skott|skytte|avslut|målskytt|målgör|nickning|volley|inlägg/.test(text)) {
        setup = `Avslutningsövning mot mål (${mins} min) med tydligt passnings-/inspelsflöde och snabb rotation så målvakt och skyttar håller värmen.`;
        coaching = "Tajma löpningen in i ytan, sikta med precision snarare än bara kraft och följ upp egna returer.";
    } else if (cat === "Taktik" || /press|offside|markering|bredda|komprimera|speluppbyggnad|linjer|zoner|försvar/.test(text)) {
        setup = `Taktisk övning (${mins} min) på anpassad plan/zonindelning där lag eller roller tränar gemensamma principer med stopp/återkoppling vid behov.`;
        coaching = "Håll ihop avstånden i laget, läs spelet i förväg och agera samlat vid bollvinst och bollförlust.";
    } else if (cat === "Spel" || /2v2|3v2|3v3|4v4|5v5|slutspel|fyramålsspel|zonsspel/.test(text)) {
        setup = `Smålagsspel (${mins} min) med jämna lag, korta matchsekvenser och tydliga regler som driver fram önskat beteende.`;
        coaching = "Gör planen stor när ni har boll och liten när ni försvarar, ta enkla beslut och växla tempo.";
    }

    return `${name} – ${setup} Coaching: ${coaching}`;
}

const updatedExercises = sandbox.exercises.map((ex) => ({
    ...ex,
    desc: buildDescription(ex)
}));

const output = `const exercises = ${JSON.stringify(updatedExercises, null, 4)};\n`;
fs.writeFileSync(targetPath, output, "utf8");

console.log(`Uppdaterade beskrivningar för ${updatedExercises.length} övningar i exercises.js (backup sparad i exercises.backup.js).`);