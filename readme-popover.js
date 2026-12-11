async function openReadmeModal(event) {
            if (event) event.preventDefault();
            const modal = document.getElementById("readme-modal");
            const contentEl = document.getElementById("readme-content");
            if (!modal || !contentEl) return;

            modal.style.display = "flex";
            contentEl.textContent = "Laddar README.md...";

            try {
                const response = await fetch("README.md", { cache: "no-store" });
                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}`);
                }
                contentEl.textContent = await response.text();
            } catch (error) {
                contentEl.textContent = `Kunde inte läsa README.md (${error.message}).`;
            }
        }

                function closeReadmeModal() {
            const modal = document.getElementById("readme-modal");
            if (modal) {
                modal.style.display = "none";
            }
        }

        let activeGroupPlayerSelection = null;

        function normalizeGroupArray(group) {
            if (Array.isArray(group)) return group;
            if (group && Array.isArray(group.players)) return group.players;
            return [];
        }

        function closeGroupPlayerPopover() {
            const popover = document.getElementById("group-player-popover");
            if (popover) {
                popover.style.display = "none";
                popover.classList.remove("open");
                popover.setAttribute("aria-hidden", "true");
            }
            activeGroupPlayerSelection = null;
        }

        function rerenderGeneratedGroupsFromState() {
            if (!Array.isArray(currentGeneratedGroups)) return;
            const filteredGroups = currentGeneratedGroups
                .map(g => normalizeGroupArray(g))
                .filter(g => g.length > 0);
            currentGeneratedGroups = filteredGroups;
            const totalPlayers = filteredGroups.reduce((sum, g) => sum + g.length, 0);
            const mode = selectedWorkoutMode;
            const criterion = selectedWorkoutCriterion;
            const strength = selectedWorkoutStrength;
            const critName = criterionLabels[criterion] || 'Viktat helhetsindex';
            const headerText = `Skapade grupper (${totalPlayers} spelare · ${mode === 'balanced' ? 'Blandade' : 'Samma nivå'} · ${critName} ${strength}%)`;
            renderGeneratedGroupsList(filteredGroups, headerText);
            setLastTrainingGroupPlan(filteredGroups, lastTrainingGroupPlan?.source || "local", lastTrainingGroupPlan?.reasoning || "");
        }

        window.handleGroupPlayerClick = function(event, groupIdx, playerIdx) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }

            if (!Array.isArray(currentGeneratedGroups)) return;
            const playersInGroup = normalizeGroupArray(currentGeneratedGroups[groupIdx]);
            const player = playersInGroup[playerIdx];
            if (!player) return;

            const popover = document.getElementById("group-player-popover");
            const titleEl = document.getElementById("group-player-popover-title");
            const movesEl = document.getElementById("group-player-popover-moves");
            const removeBtn = document.getElementById("group-player-remove-btn");
            if (!popover || !titleEl || !movesEl || !removeBtn) return;

            activeGroupPlayerSelection = { groupIdx, playerIdx };
            titleEl.textContent = `${player.name} (Grupp ${groupIdx + 1})`;
            movesEl.innerHTML = "";

            currentGeneratedGroups.forEach((targetGroup, targetIdx) => {
                if (targetIdx === groupIdx) return;
                const targetPlayers = normalizeGroupArray(targetGroup);
                if (!targetPlayers) return;
                const moveBtn = document.createElement("button");
                moveBtn.type = "button";
                moveBtn.className = "group-player-action-btn";
                moveBtn.textContent = `Flytta till Grupp ${targetIdx + 1}`;
                moveBtn.onclick = function(e) {
                    e.stopPropagation();
                    window.moveGroupPlayerTo(targetIdx);
                };
                movesEl.appendChild(moveBtn);
            });

            removeBtn.onclick = function(e) {
                e.stopPropagation();
                window.removeGroupPlayer();
            };

            const rect = event.currentTarget.getBoundingClientRect();
            const popoverWidth = 215;
            const popoverHeight = 180;
            const left = Math.min(window.innerWidth - popoverWidth - 12, Math.max(12, rect.left));
            const top = Math.min(window.innerHeight - popoverHeight - 12, Math.max(12, rect.bottom + 6));

            popover.style.left = `${left}px`;
            popover.style.top = `${top}px`;
            popover.style.display = "flex";
            popover.classList.add("open");
            popover.setAttribute("aria-hidden", "false");
        };

        window.openGroupPlayerMenu = window.handleGroupPlayerClick;

        window.moveGroupPlayerTo = function(targetGroupIdx) {
            if (!activeGroupPlayerSelection || !Array.isArray(currentGeneratedGroups)) return;
            const { groupIdx, playerIdx } = activeGroupPlayerSelection;
            if (groupIdx === targetGroupIdx) {
                closeGroupPlayerPopover();
                return;
            }
            const sourcePlayers = normalizeGroupArray(currentGeneratedGroups[groupIdx]);
            const targetPlayers = normalizeGroupArray(currentGeneratedGroups[targetGroupIdx]);
            const [movedPlayer] = sourcePlayers.splice(playerIdx, 1);
            if (!movedPlayer) return;

            targetPlayers.push(movedPlayer);
            closeGroupPlayerPopover();
            rerenderGeneratedGroupsFromState();
        };

        window.removeGroupPlayer = function() {
            if (!activeGroupPlayerSelection || !Array.isArray(currentGeneratedGroups)) return;
            const { groupIdx, playerIdx } = activeGroupPlayerSelection;
            const playersInGroup = normalizeGroupArray(currentGeneratedGroups[groupIdx]);
            playersInGroup.splice(playerIdx, 1);
            closeGroupPlayerPopover();
            rerenderGeneratedGroupsFromState();
        };

        document.addEventListener("click", function(event) {
            const popover = document.getElementById("group-player-popover");
            if (!popover || popover.style.display !== "flex") return;
            if (!popover.contains(event.target) && !event.target.closest(".group-player-btn")) {
                closeGroupPlayerPopover();
            }
        });