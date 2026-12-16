
        let selectedGroupCount = 3; // Standardvärde 3 grupper
        let selectedWorkoutMode = 'balanced'; // Standard: blandade nivåer
        let selectedWorkoutCriterion = 'weighted'; // 'weighted' | 'tech' | 'tact' | 'phys' | 'ment'
        let selectedWorkoutStrength = 65; // 0–100 %

        let selectedMatchTeamCount = 2; // Standard: 2 lag för match/cup
        let selectedMatchMode = 'balanced'; // Standard: blandade nivåer
        let selectedMatchCriterion = 'weighted'; // 'weighted' | 'tech' | 'tact' | 'phys' | 'ment'
        let selectedMatchStrength = 70; // 0–100 %
        let currentMatchProposals = [];
        let lastTrainingGroupPlan = null;

        const levelWeights = {
            tech: 0.35,
            tact: 0.35,
            phys: 0.20,
            ment: 0.10
        };

        const criterionLabels = {
            weighted: 'Viktat helhetsindex',
            tech: 'Teknik',
            tact: 'Taktik / Spelförståelse',
            phys: 'Fysik / Speltempo',
            ment: 'Mentalitet / Coachbarhet'
        };

        // Mer noggrann gradering i steg om 0.5 på skalan 1.0–5.0
        function normalizeRating(val, fallback = 2.5) {
            const num = parseFloat(String(val ?? '').replace(',', '.'));
            if (!Number.isFinite(num)) return fallback;
            const clamped = Math.max(1.0, Math.min(5.0, num));
            return Math.round(clamped * 2) / 2;
        }

        function formatRating(val) {
            return normalizeRating(val).toFixed(1);
        }

        function getRatingTier(val) {
            const n = normalizeRating(val);
            if (n < 1.75) return 1;
            if (n < 2.75) return 2;
            if (n < 3.75) return 3;
            if (n < 4.5) return 4;
            return 5;
        }

        function normalizePlayerScores(p) {
            return {
                ...p,
                tact: normalizeRating(p.tact, 2.5),
                tech: normalizeRating(p.tech, 2.5),
                ment: normalizeRating(p.ment, 2.5),
                phys: normalizeRating(p.phys, 2.5),
                primaryPos: typeof p.primaryPos === "string" ? p.primaryPos : "",
                devNotes: Array.isArray(p.devNotes) ? p.devNotes : [],
                attachments: Array.isArray(p.attachments) ? p.attachments : []
            };
        }

        function getPlayerWeightedIndex(p) {
            const tact = normalizeRating(p.tact, 2.5);
            const tech = normalizeRating(p.tech, 2.5);
            const phys = normalizeRating(p.phys, 2.5);
            const ment = normalizeRating(p.ment, 2.5);
            const totalW = (levelWeights.tech + levelWeights.tact + levelWeights.phys + levelWeights.ment) || 1;
            const sum = tech * levelWeights.tech + tact * levelWeights.tact + phys * levelWeights.phys + ment * levelWeights.ment;
            return Number((sum / totalW).toFixed(2));
        }

        function getCriterionValue(p, criterion) {
            if (!criterion || criterion === 'weighted') {
                return getPlayerWeightedIndex(p);
            }
            const val = normalizeRating(p[criterion], getPlayerWeightedIndex(p));
            return Number.isFinite(val) ? val : getPlayerWeightedIndex(p);
        }

        function getPlayerControlScore(p, criterion = 'weighted', strength = 65) {
            const targetVal = getCriterionValue(p, criterion);
            const alpha = Math.max(0, Math.min(100, Number(strength))) / 100;
            const jitter = (Math.random() - 0.5) * 2.4 * (1 - alpha);
            return targetVal * alpha + (3.0 + jitter) * (1 - alpha);
        }

        function getPrimaryRoleBucket(p) {
            const positions = Array.isArray(p.preferredPositions)
                ? p.preferredPositions
                : (p.position ? [p.position] : []);
            if (positions.includes('MV')) return 'MV';
            if (positions.some(pos => ['VB', 'CB', 'HB'].includes(pos))) return 'DEF';
            if (positions.some(pos => ['VM', 'MM', 'HM'].includes(pos))) return 'MID';
            if (positions.some(pos => ['VY', 'HY', 'Anfallare'].includes(pos))) return 'FWD';
            return 'ALL';
        }

        function distributeWithCriterionAndRoles(playersList, count, mode, criterion, strength) {
            const buckets = Array.from({ length: count }, () => []);
            if (!playersList || playersList.length === 0) return buckets;

            const scored = playersList
                .map(p => ({
                    ...normalizePlayerScores(p),
                    _critVal: getCriterionValue(p, criterion),
                    _sortScore: getPlayerControlScore(p, criterion, strength),
                    _roleBucket: getPrimaryRoleBucket(p)
                }))
                .sort((a, b) => b._sortScore - a._sortScore);

            if (mode === 'stratified') {
                const baseSize = Math.floor(scored.length / count);
                let remainder = scored.length % count;
                let cursor = 0;
                for (let t = 0; t < count; t++) {
                    const size = baseSize + (remainder > 0 ? 1 : 0);
                    if (remainder > 0) remainder--;
                    buckets[t] = scored.slice(cursor, cursor + size);
                    cursor += size;
                }
                return buckets;
            }

            scored.forEach((player, idx) => {
                const round = Math.floor(idx / count);
                const posInRound = idx % count;
                const snakeIdx = round % 2 === 0 ? posInRound : (count - 1 - posInRound);
                const maxSize = Math.ceil((idx + 1) / count);

                const candidates = buckets
                    .map((team, tIdx) => ({ team, tIdx }))
                    .filter(({ team }) => team.length < maxSize);

                candidates.sort((a, b) => {
                    const aRole = a.team.filter(m => m._roleBucket === player._roleBucket).length;
                    const bRole = b.team.filter(m => m._roleBucket === player._roleBucket).length;
                    if (aRole !== bRole) return aRole - bRole;

                    const aSum = a.team.reduce((s, m) => s + m._critVal, 0);
                    const bSum = b.team.reduce((s, m) => s + m._critVal, 0);
                    if (Math.abs(aSum - bSum) > 0.15) return aSum - bSum;

                    return a.tIdx === snakeIdx ? -1 : 1;
                });

                candidates[0].team.push(player);
            });

            return buckets;
        }

        function setLastTrainingGroupPlan(groups, source = "local", reasoning = "") {
            const nonEmptyGroups = (groups || []).filter(g => Array.isArray(g) && g.length > 0);
            const sizes = nonEmptyGroups.map(g => g.length);
            lastTrainingGroupPlan = {
                groupCount: nonEmptyGroups.length,
                totalPlayers: sizes.reduce((a, b) => a + b, 0),
                minGroupSize: sizes.length ? Math.min(...sizes) : 0,
                maxGroupSize: sizes.length ? Math.max(...sizes) : 0,
                groupSizes: sizes,
                mode: selectedWorkoutMode,
                criterion: selectedWorkoutCriterion,
                strength: selectedWorkoutStrength,
                source,
                reasoning,
                groups: nonEmptyGroups
            };
        }

        function getSessionSizingContext() {
            const checkedAttendance = document.querySelectorAll('.workout-att-chk:checked');
            const totalPresent = checkedAttendance.length;
            const hasGroups = lastTrainingGroupPlan && Array.isArray(lastTrainingGroupPlan.groups) && lastTrainingGroupPlan.groups.length > 0;

            if (hasGroups) {
                return {
                    hasGroups: true,
                    groupCount: lastTrainingGroupPlan.groupCount,
                    minGroupSize: lastTrainingGroupPlan.minGroupSize || totalPresent,
                    totalPlayers: lastTrainingGroupPlan.totalPlayers || totalPresent,
                    summaryText: `${lastTrainingGroupPlan.groupCount} grupper (${lastTrainingGroupPlan.groupSizes.join("/")} spelare)`
                };
            }

            return {
                hasGroups: false,
                groupCount: selectedGroupCount || 3,
                minGroupSize: totalPresent,
                totalPlayers: totalPresent,
                summaryText: `${totalPresent} närvarande spelare`
            };
        }

        window.createGroupsOnly = function() {
            if (typeof generateGroupsFromWorkout === "function") {
                generateGroupsFromWorkout();
            }
            if (Array.isArray(currentGeneratedGroups) && currentGeneratedGroups.length > 0) {
                setLastTrainingGroupPlan(currentGeneratedGroups, "local", "");
            }
        };

        window.setWorkoutCriterion = function(criterion) {
            selectedWorkoutCriterion = criterion || 'weighted';
            const sel = document.getElementById('workout-criterion-select');
            if (sel && sel.value !== selectedWorkoutCriterion) sel.value = selectedWorkoutCriterion;
        };

        window.setWorkoutStrength = function(val) {
            selectedWorkoutStrength = Math.max(0, Math.min(100, parseInt(val, 10) || 0));
            const slider = document.getElementById('workout-strength-slider');
            const label = document.getElementById('workout-strength-value');
            if (slider && parseInt(slider.value, 10) !== selectedWorkoutStrength) slider.value = selectedWorkoutStrength;
            if (label) label.textContent = `${selectedWorkoutStrength} %`;
        };

        window.setMatchCriterion = function(criterion) {
            selectedMatchCriterion = criterion || 'weighted';
            const sel = document.getElementById('match-criterion-select');
            if (sel && sel.value !== selectedMatchCriterion) sel.value = selectedMatchCriterion;
        };

        window.setMatchStrength = function(val) {
            selectedMatchStrength = Math.max(0, Math.min(100, parseInt(val, 10) || 0));
            const slider = document.getElementById('match-strength-slider');
            const label = document.getElementById('match-strength-value');
            if (slider && parseInt(slider.value, 10) !== selectedMatchStrength) slider.value = selectedMatchStrength;
            if (label) label.textContent = `${selectedMatchStrength} %`;
        };

        window.setGroupCount = function(count) {
            selectedGroupCount = count;
            document.querySelectorAll('.group-count-btn').forEach(btn => {
                if(parseInt(btn.getAttribute('data-count')) === count) {
                    btn.classList.add('active-btn');
                } else {
                    btn.classList.remove('active-btn');
                }
            });
        };

        window.setWorkoutMode = function(mode) {
            selectedWorkoutMode = mode;
            document.querySelectorAll('.workout-mode-btn').forEach(btn => {
                if(btn.getAttribute('data-mode') === mode) {
                    btn.classList.add('active-btn');
                } else {
                    btn.classList.remove('active-btn');
                }
            });
        };

        window.setMatchTeamCount = function(count) {
            selectedMatchTeamCount = count;
            document.querySelectorAll('.match-count-btn').forEach(btn => {
                if (parseInt(btn.getAttribute('data-count'), 10) === count) {
                    btn.classList.add('active-btn');
                } else {
                    btn.classList.remove('active-btn');
                }
            });
        };

        window.setMatchMode = function(mode) {
            selectedMatchMode = mode;
            document.querySelectorAll('.match-mode-btn').forEach(btn => {
                if (btn.getAttribute('data-mode') === mode) {
                    btn.classList.add('active-btn');
                } else {
                    btn.classList.remove('active-btn');
                }
            });
        };

        function renderWorkoutAttendance() {
            const container = document.getElementById('workout-attendance-list');
            if (!container) return;

            container.innerHTML = playersData.map((p) => `
                <label id="att-row-${p.id}" class="workout-att-row">
                    <input type="checkbox" class="workout-att-chk" data-player-id="${p.id}" checked style="width: auto; margin-bottom: 0;" onchange="updateAttendanceRowStyle(${p.id})">
                    <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${p.name}</span>
                </label>
            `).join('');
        }

        window.updateAttendanceRowStyle = function(playerId) {
            const chk = document.querySelector(`.workout-att-chk[data-player-id="${playerId}"]`);
            const row = document.getElementById(`att-row-${playerId}`);
            if (chk && row) {
                if (chk.checked) {
                    row.classList.remove('unchecked');
                } else {
                    row.classList.add('unchecked');
                }
            }
        };

        window.resetWorkoutAttendance = function() {
            document.querySelectorAll('.workout-att-chk').forEach(chk => {
                chk.checked = true;
                updateAttendanceRowStyle(parseInt(chk.getAttribute('data-player-id')));
            });
        };

        window.toggleGroupStatsDisplay = function() {
            const showStats = document.getElementById('include-group-stats').checked;
            const contentEl = document.getElementById('workout-groups-content');
            if (showStats) {
                contentEl.classList.remove('hide-stats');
            } else {
                contentEl.classList.add('hide-stats');
            }
        };

        function renderGeneratedGroupsList(groups, headerText) {
            const contentDiv = document.getElementById('workout-groups-content');
            const resultDiv = document.getElementById('workout-groups-result');
            if (!contentDiv || !resultDiv) return;

            const showStats = document.getElementById('include-group-stats') ? document.getElementById('include-group-stats').checked : true;
            const criterion = selectedWorkoutCriterion;
            const totalPlayers = (groups || []).reduce((sum, g) => sum + (Array.isArray(g) ? g.length : 0), 0);

            let html = `<h4>${headerText || `Skapade grupper (${totalPlayers} spelare)`}:</h4><hr style="margin:0.3rem 0">`;
            html += `<div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 0.5rem; margin-top: 0.5rem;">`;

            (groups || []).forEach((g, idx) => {
                if (!Array.isArray(g) || g.length === 0) return;
                const avg = (g.reduce((s, p) => s + parseFloat(getPlayerLevel(p)), 0) / g.length).toFixed(1);
                const critAvg = (g.reduce((s, p) => s + getCriterionValue(p, criterion), 0) / g.length).toFixed(1);
                html += `
                    <div class="group-card" style="margin-top: 0; margin-bottom: 0;">
                        <h5 style="margin-bottom: 0.2rem; display: flex; justify-content: space-between; align-items: center;">
                            <span>Grupp ${idx + 1} <span class="stats-span">(${g.length} st, Snitt: ${avg} · ${criterion === 'weighted' ? 'Vikt' : criterion.slice(0,4)}: ${critAvg})</span></span>
                            <button class="btn btn-secondary no-print" style="margin-top:0; width:auto; padding:0.2rem 0.5rem; font-size:0.75rem;" onclick="sendGroupToMatch(${idx})">Skicka ➔</button>
                        </h5>
                        <ol style="padding-left: 1.2rem; font-size: 0.85rem; margin-bottom: 0;">
                            ${g.map((p, pIdx) => `<li><button type="button" class="group-player-btn" onclick="openGroupPlayerMenu(event, ${idx}, ${pIdx})">${p.name}</button></li>`).join('')}
                        </ol>
                    </div>`;
            });

            html += `</div>`;
            contentDiv.innerHTML = html;
            if (!showStats) {
                contentDiv.classList.add('hide-stats');
            } else {
                contentDiv.classList.remove('hide-stats');
            }
            resultDiv.style.display = 'block';
        }

        window.generateGroupsFromWorkout = function() {
            const checkedBoxes = document.querySelectorAll('.workout-att-chk:checked');
            const presentPlayerIds = Array.from(checkedBoxes).map(chk => parseInt(chk.getAttribute('data-player-id')));

            if (presentPlayerIds.length === 0) {
                alert("Inga spelare är markerade som närvarande!");
                return;
            }

            let presentPlayers = playersData.filter(p => presentPlayerIds.includes(p.id)).map(p => {
                const norm = normalizePlayerScores(p);
                return {
                    ...norm,
                    id: p.id,
                    name: p.name,
                    level: parseFloat(getPlayerLevel(norm)),
                    weightedIndex: getPlayerWeightedIndex(norm),
                    preferredPositions: p.preferredPositions || [p.position || "MM"]
                };
            });

            const mode = selectedWorkoutMode;
            const paramVal = selectedGroupCount;
            const criterion = selectedWorkoutCriterion;
            const strength = selectedWorkoutStrength;

            const groups = distributeWithCriterionAndRoles(presentPlayers, paramVal, mode, criterion, strength);
            currentGeneratedGroups = groups;
            setLastTrainingGroupPlan(groups, "local", "");

            const critName = criterionLabels[criterion] || 'Viktat helhetsindex';
            const headerText = `Skapade grupper (${presentPlayers.length} spelare · ${mode === 'balanced' ? 'Blandade' : 'Samma nivå'} · ${critName} ${strength}%)`;
            renderGeneratedGroupsList(groups, headerText);
        };