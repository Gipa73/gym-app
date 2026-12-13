/* GymAI - logica dell'app (funziona interamente nel browser, anche offline) */
(function () {
    'use strict';

    // --- STORAGE ---
    const STORAGE_KEYS = {
        sections: 'gym_sections_data',
        progress: 'gym_sets_progress',
        position: 'gym_last_position'
    };

    let currentSectionIndex = 0;
    let currentDayIndex = 0;
    let sectionsData = [];
    let setsProgress = {}; // { "sectionIdx-dayIdx-exIdx-setIdx": true }

    const $ = id => document.getElementById(id);
    const fileInput = $('fileInput'), uploadContainer = $('uploadContainer'), appContainer = $('appContainer'),
        tabsContainer = $('tabsContainer'), routineContainer = $('routineContainer'), routineTitle = $('routineTitle'),
        routineSubtitle = $('routineSubtitle'), demoBtn = $('demoBtn'), resetBtn = $('resetBtn'), messageArea = $('messageArea'),
        loadingOverlay = $('loadingOverlay'), loadingText = $('loadingText'), videoModal = $('videoModal'), videoFrame = $('videoFrame'),
        closeVideoBtn = $('closeVideoBtn'), menuBtn = $('menuBtn'), sidebar = $('sidebar'), sidebarOverlay = $('sidebarOverlay'),
        closeSidebarBtn = $('closeSidebarBtn'), sectionsList = $('sectionsList'), loadSavedBtn = $('loadSavedBtn'),
        restTimerBar = $('restTimerBar'), restTimerDisplay = $('restTimerDisplay'), restTimerExName = $('restTimerExName'),
        restTimerProgress = $('restTimerProgress'), restTimerSkip = $('restTimerSkip'), restTimerAdd15 = $('restTimerAdd15'),
        resetDayBtn = $('resetDayBtn'), pasteBtn = $('pasteBtn'), pasteModal = $('pasteModal'), pasteArea = $('pasteArea'),
        confirmPasteBtn = $('confirmPasteBtn'), closePasteBtn = $('closePasteBtn'), installBtn = $('installBtn'),
        iosModal = $('iosModal'), closeIosBtn = $('closeIosBtn'), updateBanner = $('updateBanner'), updateBtn = $('updateBtn');

    function escapeHtml(str) {
        if (str === undefined || str === null) return '';
        return String(str)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    }

    function show(el, display = 'flex') { el.classList.remove('hidden'); if (display) el.classList.add(display); }
    function hide(el, display = 'flex') { el.classList.add('hidden'); if (display) el.classList.remove(display); }

    // --- AUDIO (sbloccato al primo tocco, necessario su iOS) ---
    let audioCtx = null;
    function unlockAudio() {
        try {
            if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            if (audioCtx.state === 'suspended') audioCtx.resume();
        } catch (e) { /* audio non disponibile */ }
    }
    function playBeep() {
        try {
            unlockAudio();
            if (audioCtx) {
                [0, 0.45].forEach(offset => {
                    const osc = audioCtx.createOscillator();
                    const gain = audioCtx.createGain();
                    osc.type = 'sine';
                    osc.frequency.value = 880;
                    const t = audioCtx.currentTime + offset;
                    gain.gain.setValueAtTime(0.2, t);
                    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
                    osc.connect(gain); gain.connect(audioCtx.destination);
                    osc.start(t); osc.stop(t + 0.35);
                });
            }
        } catch (e) { /* ignora */ }
        if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    }

    // --- WAKE LOCK: lo schermo resta acceso durante l'allenamento ---
    let wakeLock = null;
    async function requestWakeLock() {
        try {
            if ('wakeLock' in navigator && document.visibilityState === 'visible' && !wakeLock) {
                wakeLock = await navigator.wakeLock.request('screen');
                wakeLock.addEventListener('release', () => { wakeLock = null; });
            }
        } catch (e) { wakeLock = null; }
    }
    function releaseWakeLock() {
        if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
    }

    // --- TIMER DI RECUPERO (basato sull'orario: resta preciso anche se l'app va in background) ---
    let restTimerInterval = null;
    let restEndAt = 0;
    let restTimerTotal = 0;

    // Converte "90s", "90\"", "2 min", "2'", "1'30", "1:30", "1,5 min", "60" in secondi
    function parseRestToSeconds(str) {
        if (!str) return 0;
        const s = String(str).toLowerCase().replace(/’/g, "'").replace(/[”″]/g, '"').trim();
        let m = s.match(/^(\d+):(\d{1,2})$/);
        if (m) return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
        m = s.match(/^(\d+)\s*'\s*(\d{1,2})\s*(?:"|'')?$/);
        if (m) return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
        let total = 0, found = false;
        const minMatch = s.match(/(\d+(?:[.,]\d+)?)\s*(?:min(?:uti)?|m(?![a-z])|'(?!'))/);
        if (minMatch) { total += parseFloat(minMatch[1].replace(',', '.')) * 60; found = true; }
        const secMatch = s.match(/(\d+(?:[.,]\d+)?)\s*(?:sec(?:ondi)?|s(?![a-z])|"|'')/);
        if (secMatch) { total += parseFloat(secMatch[1].replace(',', '.')); found = true; }
        if (!found) {
            const numMatch = s.match(/(\d+(?:[.,]\d+)?)/);
            if (numMatch) {
                const n = parseFloat(numMatch[1].replace(',', '.'));
                total = n <= 5 ? n * 60 : n; // "rec 2" = 2 minuti, "rec 90" = 90 secondi
            }
        }
        return Math.round(total) || 0;
    }

    function formatTime(totalSeconds) {
        const m = Math.floor(totalSeconds / 60);
        const s = totalSeconds % 60;
        return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }

    // "90" -> "90s", "2" -> "2 min"; le altre forme restano come scritte
    function formatRestLabel(rest) {
        if (!/^\d+$/.test(rest)) return rest;
        return parseInt(rest, 10) <= 5 ? `${rest} min` : `${rest}s`;
    }

    function stopRestTimer() {
        if (restTimerInterval) clearInterval(restTimerInterval);
        restTimerInterval = null;
        restEndAt = 0;
        hide(restTimerBar, null);
    }

    function updateRestTimer() {
        if (!restEndAt) return;
        const remaining = Math.ceil((restEndAt - Date.now()) / 1000);
        if (remaining <= 0) {
            restTimerDisplay.textContent = '00:00';
            restTimerProgress.style.width = '0%';
            playBeep();
            stopRestTimer();
            return;
        }
        restTimerDisplay.textContent = formatTime(remaining);
        restTimerProgress.style.width = `${Math.max(0, (remaining / restTimerTotal) * 100)}%`;
    }

    function startRestTimer(seconds, exerciseName) {
        if (!seconds || seconds <= 0) return;
        if (restTimerInterval) clearInterval(restTimerInterval);
        restTimerTotal = seconds;
        restEndAt = Date.now() + seconds * 1000;
        restTimerExName.textContent = exerciseName || 'Esercizio';
        restTimerDisplay.textContent = formatTime(seconds);
        restTimerProgress.style.width = '100%';
        show(restTimerBar, null);
        restTimerInterval = setInterval(updateRestTimer, 250);
    }

    restTimerSkip.onclick = stopRestTimer;
    restTimerAdd15.onclick = () => {
        if (!restEndAt) return;
        restEndAt += 15000;
        restTimerTotal += 15;
        updateRestTimer();
    };

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            updateRestTimer();
            if (!appContainer.classList.contains('hidden')) requestWakeLock();
        }
    });

    // --- MESSAGGI ---
    let messageTimeout = null;
    function showMessage(msg, isError = false) {
        messageArea.textContent = msg;
        messageArea.className = `mt-6 text-sm font-bold transition-opacity duration-300 opacity-100 px-4 text-center ${isError ? 'text-red-500' : 'text-green-400'}`;
        clearTimeout(messageTimeout);
        messageTimeout = setTimeout(() => messageArea.classList.replace('opacity-100', 'opacity-0'), 6000);
    }

    // --- PERSISTENZA ---
    function saveJSON(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { console.warn('Salvataggio non riuscito:', e); }
    }
    function loadJSON(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (e) { return fallback; }
    }
    const saveSectionsToStorage = data => saveJSON(STORAGE_KEYS.sections, data);
    const loadSectionsFromStorage = () => {
        const data = normalizeSections(loadJSON(STORAGE_KEYS.sections, null));
        return data.length ? data : null;
    };
    const saveProgress = () => saveJSON(STORAGE_KEYS.progress, setsProgress);
    const loadProgress = () => loadJSON(STORAGE_KEYS.progress, {}) || {};
    const savePosition = () => saveJSON(STORAGE_KEYS.position, { s: currentSectionIndex, d: currentDayIndex });

    // Chiede al browser di non cancellare i dati salvati quando lo spazio scarseggia
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

    loadSavedBtn.onclick = () => {
        const saved = loadSectionsFromStorage();
        if (saved) {
            setsProgress = loadProgress();
            const pos = loadJSON(STORAGE_KEYS.position, { s: 0, d: 0 }) || {};
            renderSections(saved, pos.s, pos.d);
        } else {
            loadSavedBtn.classList.add('hidden');
            showMessage('Nessuna scheda salvata trovata.', true);
        }
    };

    // --- PARSER LOCALE ---
    // Riconosce intestazioni (settimana/giorno) e righe di esercizio come
    // "Panca piana 4x8-10 rec 90s (scendere lenti)", "Squat 5 serie da 5 recupero 2'",
    // righe di tabella "Panca piana  4  10  90\"" e righe CSV "Panca;4;10;90s;note".

    const SECTION_HEADER_REGEX = /^(settimana|sett\.|week|mese|month|fase|blocco|microciclo|mesociclo|ciclo|protocollo|programma|periodo)\b/i;
    const MONTH_REGEX = /(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|protocollo|mese)/i;
    // Marcatori prodotti dalla lettura dei PDF a tabella
    const FIELD_SEP = '\u001F';   // riga di tabella: nome␟serie␟recupero␟carico␟note
    const GROUP_MARK = '\u001E';  // riga con solo testo dentro una tabella (titoli, "Oppure", gruppi)
    const DAY_HEADER_REGEX = /^(giorno|day|allenamento|seduta|workout|sessione|luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabato|domenica|scheda\s+[a-z0-9]\b)/i;
    const TABLE_HEADER_REGEX = /^(esercizi?o?|exercises?|nome)\b.*\b(serie|sets?|rip|reps?|ripetizioni)\b/i;
    const YOUTUBE_REGEX = /https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^\s]*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})\S*/i;

    function cleanHeader(line) {
        return line.replace(/[:\-–—|]+\s*$/, '').trim();
    }

    // Se la riga è una riga di tabella/CSV la riscrive nel formato "Nome 4x10 rec 90 (note)"
    function normalizeCells(line, isCsv) {
        let cells = null;
        if (line.includes('\t')) cells = line.split('\t');
        else if (line.includes(';')) cells = line.split(';');
        else if (isCsv && line.includes(',')) cells = line.split(',');
        if (!cells) return line;
        cells = cells.map(c => c.trim().replace(/^"(.*)"$/, '$1')).filter(c => c.length > 0);
        if (cells.length < 2) return cells.join(' ');
        const [name, c1, c2, c3, ...rest] = cells;
        if (/^\d{1,2}$/.test(c1) && c2 && /^(\d+(\s*[-/]\s*\d+)?|max)/i.test(c2)) {
            let out = `${name} ${c1}x${c2}`;
            if (c3) out += ` rec ${c3}`;
            if (rest.length) out += ` (${rest.join(', ')})`;
            return out;
        }
        return cells.join(' ');
    }

    function fixParens(str) {
        const open = (str.match(/\(/g) || []).length, close = (str.match(/\)/g) || []).length;
        return open > close ? str + ')' : str;
    }

    // Riga di tabella già divisa in colonne (da PDF)
    function parseTableRow(line) {
        const clean = v => (v || '').replace(/\(\s*nota\s*\)/gi, ' ').replace(/\s{2,}/g, ' ').trim();
        let [name, setsCell, repsCell, restCell, loadCell, notesCell] = line.split(FIELD_SEP).slice(1).map(clean);
        let sets = '', reps = '';
        if (repsCell) setsCell = `${setsCell}x${repsCell}`;   // colonne separate "Serie" e "Ripetizioni" 
        setsCell = setsCell.replace(/\b(colpi|rip(?:etizioni)?|reps?)\b\.?/gi, '').replace(/\s{2,}/g, ' ').trim();
        let m = setsCell.match(/^(\d+)\s*[x×]\s*(.+)$/i);
        if (m) {
            sets = m[1];
            reps = m[2].replace(/\+\s*\d+\s*[x×]\s*/gi, '+ ').replace(/\bx\s*gamba\b/i, 'per gamba').trim();
        } else if (/^\d+(\s*-\s*\d+)+/.test(setsCell)) {           // "12-10-8-8" = una serie per numero
            sets = String(setsCell.match(/\d+/g).length);
            reps = setsCell.replace(/\s+/g, '');
        } else if (setsCell) {
            reps = setsCell;
        }
        const load = loadCell.replace(/^(peso|carico)\s*:?\s*/i, '').trim();
        let notes = notesCell.replace(/^\(\s*/, '').replace(/\s*\)$/, '').trim();
        name = fixParens(name || 'Esercizio');
        return { name: name.charAt(0).toUpperCase() + name.slice(1), sets: sets || '3', reps, rest: restCell, load, notes, videoId: '' };
    }

    function parseExerciseLine(rawLine) {
        if (rawLine.startsWith(FIELD_SEP)) return parseTableRow(rawLine);
        let line = rawLine.trim()
            .replace(/’/g, "'").replace(/[”″]/g, '"')
            .replace(/^(?:[-•*·▪●►–]+|\d{1,2}[.)])\s+/, '') // elenchi puntati/numerati
            .replace(/\(\s*nota\s*\)/gi, ' ').replace(/\s{2,}/g, ' ');

        // 0) Link YouTube nella riga
        let videoId = '';
        const yt = line.match(YOUTUBE_REGEX);
        if (yt) {
            videoId = yt[1];
            line = (line.slice(0, yt.index) + line.slice(yt.index + yt[0].length)).trim();
        }

        // 1) Note tra parentesi in fondo: "(scendere lenti)"
        let notes = '';
        const notesMatch = line.match(/\(([^)]+)\)\s*$/);
        if (notesMatch) {
            notes = notesMatch[1].trim();
            line = line.slice(0, notesMatch.index).trim();
        }

        // 2) Recupero: "rec 90s", "rec. 1'30", "recupero: 2 min", "pausa 60\""
        let rest = '';
        const restMatch = line.match(/\b(?:rec(?:upero)?|pausa|riposo|rest)\.?\s*[:\-=]?\s*(\d+(?:[.,:]\d+)?\s*(?:'\s*\d{1,2}\s*(?:"|'')?|''|'|"|min(?:uti)?\.?|m\b|sec(?:ondi)?\.?|s\b)?)/i);
        if (restMatch) {
            rest = restMatch[1].trim();
            line = (line.slice(0, restMatch.index) + line.slice(restMatch.index + restMatch[0].length)).trim();
        }

        // 3) Serie x Ripetizioni: "4x10", "4 x 8-10", "4×10", "3x30s", "3xmax", "4 serie da 10"
        let sets = '', reps = '';
        const REPS = '(\\d+(?:\\s*[-/÷]\\s*\\d+)*(?:\\s*(?:s|sec|")(?![a-z]))?|max|cedimento)';
        let srMatch = line.match(new RegExp(`(\\d+)\\s*(?:serie|sets?)?\\s*[x×X*]\\s*${REPS}`, 'i'))
            || line.match(new RegExp(`(\\d+)\\s*(?:serie|sets?)\\s*(?:da|di|x|of)?\\s*${REPS}`, 'i'));
        if (srMatch) {
            sets = srMatch[1];
            reps = srMatch[2].replace(/\s+/g, '');
            line = (line.slice(0, srMatch.index) + line.slice(srMatch.index + srMatch[0].length)).trim();
        } else {
            // Riga di tabella da PDF: "Panca piana 4 10 90\""
            const tbl = line.match(/^(.*?[a-zà-ü].*?)\s+([1-9]|1[0-2])\s+(\d{1,3}(?:\s*[-/]\s*\d{1,3})?|max)(?:\s+(\d+(?:[.,:']\d+)?\s*(?:"|''|'|s|sec|min)?))?$/i);
            if (tbl) {
                line = tbl[1];
                sets = tbl[2];
                reps = tbl[3].replace(/\s+/g, '');
                if (tbl[4] && !rest) rest = tbl[4].trim();
            }
        }

        // 4) Pulizia del nome
        let name = line
            .replace(/\b(rip(?:etizioni)?|reps?|serie)\b\.?/gi, ' ')
            .replace(/\s{2,}/g, ' ')
            .replace(/^[\s:\-–—|,;.]+/, '')
            .replace(/[\s:\-–—|,;]+$/, '')
            .trim();
        if (!name) name = 'Esercizio';
        name = name.charAt(0).toUpperCase() + name.slice(1);

        return { name, sets: sets || '3', reps, rest, load: '', notes, videoId };
    }

    function parseWorkoutTextLocally(rawText, isCsv = false) {
        const lines = rawText.replace(/\r/g, '').split('\n').map(l => l.trim()).filter(l => l.length > 0);
        const sections = [];
        let currentSection = null;
        let currentDay = null;

        function newSection(name) {
            currentSection = { sectionName: name, days: [] };
            sections.push(currentSection);
            currentDay = null;
        }
        function newDay(name) {
            if (!currentSection) newSection('Scheda');
            currentDay = { name, exercises: [] };
            currentSection.days.push(currentDay);
        }

        // Righe senza numeri in cima al testo (es. "Scheda di Mario"): sono titoli se poi
        // arriva un'intestazione o un esercizio vero; altrimenti sono esercizi.
        let pending = [];
        const flushPending = asExercises => {
            if (asExercises && pending.length) {
                if (!currentDay) newDay('Giorno 1');
                pending.forEach(l => currentDay.exercises.push(parseExerciseLine(l)));
            }
            pending = [];
        };

        let alternativeOf = '';
        const addExercise = ex => {
            if (!currentDay) newDay('Giorno 1');
            if (alternativeOf) {
                ex.notes = `In alternativa a: ${alternativeOf}` + (ex.notes ? ` · ${ex.notes}` : '');
                alternativeOf = '';
            }
            currentDay.exercises.push(ex);
        };

        lines.forEach(rawLine => {
            const isTableRow = rawLine.startsWith(FIELD_SEP);
            const isGroup = rawLine.startsWith(GROUP_MARK);
            if (isTableRow) {
                flushPending(false);
                addExercise(parseExerciseLine(rawLine));
                return;
            }
            const line = isGroup ? rawLine.slice(1).trim() : normalizeCells(rawLine, isCsv);
            if (!/[a-zà-ü]/i.test(line)) return;
            if (/^(oppure|in alternativa|o in alternativa)\b[\s:]*$/i.test(line)) {
                const prev = currentDay && currentDay.exercises[currentDay.exercises.length - 1];
                if (prev) alternativeOf = prev.name;
                return;
            }          // solo numeri/simboli (es. "-----", "1/2")
            if (/^pag(ina)?\.?\s*\d+/i.test(line)) return; // numeri di pagina
            if (TABLE_HEADER_REGEX.test(line)) return;      // intestazione tabella
            if (SECTION_HEADER_REGEX.test(line)) {
                flushPending(false);
                newSection(cleanHeader(line));
            } else if (DAY_HEADER_REGEX.test(line)) {
                flushPending(false);
                newDay(cleanHeader(line));
            } else if (!currentDay && !/\d/.test(line)) {
                pending.push(line);
            } else if (/[:?]\s*:?\s*$/.test(line) && !/\d\s*[x×]/i.test(line)) {
                return;                                     // campi da compilare ("Data di pagamento:")
            } else if (isGroup && !/\d/.test(line) && line.split(/\s+/).length <= 3) {
                newDay(cleanHeader(line));                  // gruppo nella tabella ("Addome", "Polpacci")
            } else {
                flushPending(false);
                addExercise(parseExerciseLine(line));
            }
        });
        flushPending(true);

        return normalizeSections(sections);
    }

    function normalizeSections(rawSections) {
        if (!Array.isArray(rawSections)) return [];
        return rawSections
            .filter(s => s && Array.isArray(s.days))
            .map(s => ({
                sectionName: String(s.sectionName || 'Scheda'),
                days: s.days
                    .filter(d => d && Array.isArray(d.exercises) && d.exercises.length > 0)
                    .map(d => ({
                        name: String(d.name || 'Giorno'),
                        exercises: d.exercises.map(ex => ({
                            name: String(ex?.name || 'Esercizio'),
                            sets: String(ex?.sets || '3'),
                            reps: String(ex?.reps || ''),
                            rest: String(ex?.rest || ''),
                            load: String(ex?.load || ''),
                        notes: String(ex?.notes || ''),
                            videoId: String(ex?.videoId || '')
                        }))
                    }))
            }))
            .filter(s => s.days.length > 0);
    }

    function processText(rawText, isCsv = false) {
        if (!rawText || !rawText.trim()) {
            hideLoading();
            showMessage('Il file sembra vuoto.', true);
            return;
        }
        try {
            const sections = parseWorkoutTextLocally(rawText, isCsv);
            if (!sections.length) {
                throw new Error("Non ho trovato esercizi riconoscibili. Prova con righe tipo 'Panca piana 4x10 rec 90s'.");
            }
            setsProgress = {};
            saveProgress();
            saveSectionsToStorage(sections);
            loadSavedBtn.classList.remove('hidden');
            // Schede mensili/protocolli: apre l'ultimo, cioè quello in corso
            const chronological = sections.length > 1 && sections.every(sec => MONTH_REGEX.test(sec.sectionName));
            const start = chronological ? sections.length - 1 : 0;
            renderSections(sections, start, 0);
            if (chronological) savePosition();
        } catch (err) {
            console.error(err);
            showMessage(err.message, true);
        } finally {
            hideLoading();
        }
    }

    function showLoading(text) { loadingText.textContent = text; show(loadingOverlay); }
    function hideLoading() { hide(loadingOverlay); }

    // --- INTERFACCIA ---
    function renderSections(data, sectionIdx = 0, dayIdx = 0) {
        sectionsData = data;
        hide(uploadContainer, null);
        show(appContainer);
        resetBtn.classList.remove('hidden');
        menuBtn.classList.toggle('hidden', sectionsData.length <= 1);

        currentSectionIndex = Math.min(Math.max(0, sectionIdx | 0), sectionsData.length - 1);
        const days = sectionsData[currentSectionIndex].days;
        currentDayIndex = Math.min(Math.max(0, dayIdx | 0), days.length - 1);

        renderSidebar();
        renderDay();
        requestWakeLock();
    }

    function renderSidebar() {
        sectionsList.innerHTML = '';
        sectionsData.forEach((section, index) => {
            const btn = document.createElement('button');
            const isActive = index === currentSectionIndex;
            btn.className = `w-full text-left px-4 py-3 rounded-xl border transition-all duration-300 font-bold ${isActive ? 'bg-gym-gold bg-opacity-10 border-gym-gold text-gym-gold shadow-gold' : 'bg-transparent border-gray-800 text-gray-400 hover:border-gray-500'}`;
            btn.innerHTML = `<i class="fas fa-folder-open mr-2"></i> ${escapeHtml(section.sectionName)}`;
            btn.onclick = () => {
                currentSectionIndex = index;
                currentDayIndex = 0;
                renderSidebar();
                renderDay();
                closeSidebar();
            };
            sectionsList.appendChild(btn);
        });
    }

    function renderDay() {
        const section = sectionsData[currentSectionIndex];
        const days = section.days;
        const day = days[currentDayIndex];
        savePosition();

        routineSubtitle.innerHTML = sectionsData.length > 1 || section.sectionName !== 'Scheda'
            ? `<i class="fas fa-layer-group text-gym-gold mr-1"></i> <span class="text-white">${escapeHtml(section.sectionName)}</span>`
            : '';
        routineTitle.textContent = day.name;

        // Tabs dei giorni
        tabsContainer.innerHTML = '';
        tabsContainer.classList.toggle('hidden', days.length <= 1);
        days.forEach((d, dayIndex) => {
            const isActive = dayIndex === currentDayIndex;
            const tab = document.createElement('button');
            tab.className = `whitespace-nowrap px-5 py-2 rounded-full font-bold text-sm transition-all duration-300 border border-gym-gold ${isActive ? 'bg-gym-gold text-black shadow-gold border-opacity-100' : 'bg-gym-card text-gym-goldLight border-opacity-30 hover:bg-gray-800'}`;
            tab.textContent = d.name;
            tab.onclick = () => { currentDayIndex = dayIndex; renderDay(); };
            tabsContainer.appendChild(tab);
            if (isActive) requestAnimationFrame(() => tab.scrollIntoView({ block: 'nearest', inline: 'center' }));
        });

        // Esercizi
        routineContainer.innerHTML = '';
        const dayContainer = document.createElement('div');
        dayContainer.className = 'w-full flex flex-col gap-4 fade-in';

        day.exercises.forEach((ex, exIndex) => {
            const card = document.createElement('div');
            card.className = 'bg-gym-card rounded-2xl p-5 border border-gray-800 shadow-lg';

            const repsLabel = ex.reps ? (/^[\d\s\-/÷]+$/.test(ex.reps) ? `${ex.reps} reps` : ex.reps) : '';
            const meta = [];
            meta.push(`<span><i class="fas fa-layer-group text-gym-gold mr-1"></i> ${escapeHtml(ex.sets)} serie</span>`);
            if (repsLabel) meta.push(`<span><i class="fas fa-redo text-gym-gold mr-1"></i> ${escapeHtml(repsLabel)}</span>`);
            if (ex.load) meta.push(`<span><i class="fas fa-weight-hanging text-gym-gold mr-1"></i> ${escapeHtml(ex.load)}</span>`);
            if (ex.rest) meta.push(`<span><i class="fas fa-hourglass-half text-gym-gold mr-1"></i> ${escapeHtml(formatRestLabel(ex.rest))}</span>`);

            const videoBtnHtml = ex.videoId
                ? `<button type="button" class="video-btn w-10 h-10 rounded-full bg-gym-gold bg-opacity-10 flex-shrink-0 flex items-center justify-center text-gym-gold border border-gym-gold border-opacity-30 hover:bg-gym-gold hover:text-black transition duration-300 shadow-gold" aria-label="Guarda video esecuzione"><i class="fas fa-play ml-1"></i></button>`
                : `<button type="button" class="search-btn w-10 h-10 rounded-full flex-shrink-0 flex items-center justify-center text-gray-500 border border-gray-700 hover:text-gym-gold hover:border-gym-gold transition duration-300" aria-label="Cerca video esecuzione"><i class="fas fa-magnifying-glass"></i></button>`;

            card.innerHTML = `<div class="flex justify-between items-start gap-3">
                    <div class="min-w-0">
                        <h3 class="text-lg font-bold text-white leading-tight break-words">${escapeHtml(ex.name)}</h3>
                        <p class="text-sm text-gray-400 mt-2 flex flex-wrap gap-x-4 gap-y-1">${meta.join('')}</p>
                        ${ex.notes ? `<p class="text-xs text-gym-goldLight italic mt-2 opacity-80"><i class="fas fa-info-circle mr-1"></i> ${escapeHtml(ex.notes)}</p>` : ''}
                    </div>
                    ${videoBtnHtml}
                </div>`;

            const videoBtn = card.querySelector('.video-btn');
            if (videoBtn) videoBtn.addEventListener('click', () => openVideo(ex.videoId));
            const searchBtn = card.querySelector('.search-btn');
            if (searchBtn) searchBtn.addEventListener('click', () => {
                if (!navigator.onLine) { alertInline(card, 'Serve una connessione per cercare il video.'); return; }
                window.open(`https://www.youtube.com/results?search_query=${encodeURIComponent(ex.name + ' esecuzione')}`, '_blank', 'noopener');
            });

            // Cerchietti delle serie
            const setsContainer = document.createElement('div');
            setsContainer.className = 'flex flex-wrap gap-3 mt-4 pt-4 border-t border-gray-800';
            const numSets = Math.min(Math.max(parseInt(ex.sets, 10) || 3, 1), 20);

            for (let i = 0; i < numSets; i++) {
                const progressKey = `${currentSectionIndex}-${currentDayIndex}-${exIndex}-${i}`;
                const setBtn = document.createElement('button');
                setBtn.type = 'button';
                const isDone = !!setsProgress[progressKey];
                setBtn.setAttribute('aria-pressed', String(isDone));
                setBtn.setAttribute('aria-label', `Serie ${i + 1}`);
                applySetStyle(setBtn, isDone, i);

                setBtn.onclick = function () {
                    unlockAudio();
                    const nowDone = !setsProgress[progressKey];
                    if (nowDone) setsProgress[progressKey] = true; else delete setsProgress[progressKey];
                    applySetStyle(this, nowDone, i);
                    this.setAttribute('aria-pressed', String(nowDone));
                    saveProgress();
                    updateCardDone(card, setsContainer);
                    if (nowDone && navigator.vibrate) navigator.vibrate(30);
                    // Timer solo quando la serie viene completata e non è l'ultima
                    if (nowDone && i < numSets - 1) startRestTimer(parseRestToSeconds(ex.rest), ex.name);
                };
                setsContainer.appendChild(setBtn);
            }

            card.appendChild(setsContainer);
            updateCardDone(card, setsContainer);
            dayContainer.appendChild(card);
        });
        routineContainer.appendChild(dayContainer);
    }

    function alertInline(card, text) {
        let p = card.querySelector('.inline-alert');
        if (!p) {
            p = document.createElement('p');
            p.className = 'inline-alert text-xs text-red-400 mt-2';
            card.firstElementChild.firstElementChild.appendChild(p);
        }
        p.textContent = text;
        setTimeout(() => p.remove(), 3000);
    }

    function updateCardDone(card, setsContainer) {
        const all = setsContainer.children.length;
        const done = setsContainer.querySelectorAll('[aria-pressed="true"]').length;
        card.classList.toggle('border-gym-gold', all > 0 && done === all);
        card.classList.toggle('border-gray-800', !(all > 0 && done === all));
    }

    function applySetStyle(btn, isDone, setNumber) {
        btn.className = `w-10 h-10 rounded-full border-2 flex items-center justify-center font-bold transition duration-300 ${isDone ? 'bg-gym-gold border-gym-gold text-black shadow-gold' : 'bg-gym-dark border-gray-600 text-gray-400 hover:border-gym-gold'}`;
        btn.innerHTML = isDone ? '<i class="fas fa-check"></i>' : String(setNumber + 1);
    }

    resetDayBtn.onclick = () => {
        const prefix = `${currentSectionIndex}-${currentDayIndex}-`;
        Object.keys(setsProgress).forEach(k => { if (k.startsWith(prefix)) delete setsProgress[k]; });
        saveProgress();
        stopRestTimer();
        renderDay();
    };

    // --- MENU ---
    function openSidebar() { sidebarOverlay.classList.remove('hidden'); sidebar.classList.remove('-translate-x-full'); }
    function closeSidebar() { sidebarOverlay.classList.add('hidden'); sidebar.classList.add('-translate-x-full'); }
    menuBtn.onclick = openSidebar;
    closeSidebarBtn.onclick = closeSidebar;
    sidebarOverlay.onclick = closeSidebar;

    // --- PDF ---
    // Ricostruisce le righe dalla posizione del testo. Se trova l'intestazione di una tabella
    // ("Serie e ripetizioni | Recupero | Carico | Note") assegna ogni testo alla sua colonna.
    // Le righe barrate vengono scartate.

    function mulMatrix(a, b) {
        return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3],
            a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
    }

    // Linee orizzontali disegnate nella pagina (sottolineature, barrature)
    async function getHorizontalLines(page) {
        const lines = [];
        try {
            const O = pdfjsLib.OPS;
            const ol = await page.getOperatorList();
            let ctm = [1, 0, 0, 1, 0, 0];
            const stack = [];
            const pt = (x, y) => [ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]];
            const addSeg = (a, b) => {
                if (Math.abs(a[1] - b[1]) < 0.6 && Math.abs(a[0] - b[0]) > 2) {
                    lines.push({ x1: Math.min(a[0], b[0]), x2: Math.max(a[0], b[0]), y: (a[1] + b[1]) / 2 });
                }
            };
            for (let i = 0; i < ol.fnArray.length; i++) {
                const fn = ol.fnArray[i], args = ol.argsArray[i];
                if (fn === O.save) stack.push(ctm);
                else if (fn === O.restore) ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
                else if (fn === O.transform) ctm = mulMatrix(ctm, args);
                else if (fn === O.constructPath) {
                    const [ops, c] = args;
                    let k = 0, cur = null;
                    for (const op of ops) {
                        if (op === O.moveTo) { cur = pt(c[k], c[k + 1]); k += 2; }
                        else if (op === O.lineTo) { const nx = pt(c[k], c[k + 1]); if (cur) addSeg(cur, nx); cur = nx; k += 2; }
                        else if (op === O.rectangle) {
                            const [x, y, w, h] = c.slice(k, k + 4); k += 4;
                            const a = pt(x, y), b = pt(x + w, y + h);
                            if (Math.abs(a[1] - b[1]) < 2.5) addSeg([a[0], (a[1] + b[1]) / 2], [b[0], (a[1] + b[1]) / 2]);
                        }
                        else if (op === O.curveTo) k += 6;
                        else if (op === O.curveTo2 || op === O.curveTo3) k += 4;
                    }
                }
            }
        } catch (e) { console.warn('Analisi linee PDF non riuscita:', e); }
        return lines;
    }

    function isStruck(item, lines) {
        if (!item.w) return false;
        return lines.some(l => {
            if (l.y < item.y + item.h * 0.15 || l.y > item.y + item.h * 0.75) return false;
            const overlap = Math.min(l.x2, item.x + item.w) - Math.max(l.x1, item.x);
            return overlap > item.w * 0.5;
        });
    }

    async function extractPdfText(arrayBuffer) {
        if (typeof pdfjsLib === 'undefined') throw new Error('Lettore PDF non disponibile. Ricarica la pagina.');
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';
        const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
        const out = [];
        let cols = null; // posizioni x delle colonne della tabella

        const joinItems = items => {
            let text = '', prevEnd = null;
            items.forEach(it => {
                if (prevEnd !== null && it.x - prevEnd > 1 && !/\s$/.test(text) && !/^\s/.test(it.str)) text += ' ';
                text += it.str;
                prevEnd = it.x + it.w;
            });
            return text.replace(/\s{2,}/g, ' ').trim();
        };

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
            const page = await pdf.getPage(pageNum);
            const content = await page.getTextContent();
            const hLines = await getHorizontalLines(page);
            const rows = [];
            content.items.forEach(item => {
                if (!item.str || !item.str.trim()) return;
                const x = item.transform[4], y = item.transform[5];
                const h = Math.abs(item.transform[3]) || item.height || 10;
                let row = rows.find(r => Math.abs(r.y - y) < Math.max(2, h * 0.5));
                if (!row) { row = { y, items: [] }; rows.push(row); }
                const it = { x, y, h, w: item.width || 0, str: item.str };
                it.struck = isStruck(it, hLines);
                row.items.push(it);
            });
            rows.sort((a, b) => b.y - a.y);

            rows.forEach(row => {
                const items = row.items.sort((a, b) => a.x - b.x);
                const find = re => items.find(it => re.test(it.str.trim()));
                const setsHead = find(/^(serie|sets?)\b/i), restHead = find(/^(recupero|rec\.?|riposo|pausa)$/i) || find(/^recupero/i);

                // Intestazione di tabella: memorizza le colonne
                if (setsHead && restHead) {
                    const loadHead = find(/^(carico|peso|kg)/i), notesHead = find(/^note/i);
                    const repsHead = /rip|rep/i.test(setsHead.str) ? null : find(/^(ripetizioni|rip\.?|reps?)$/i);
                    cols = { sets: setsHead.x, reps: repsHead ? repsHead.x : null, rest: restHead.x, load: loadHead ? loadHead.x : null, notes: notesHead ? notesHead.x : null };
                    const label = joinItems(items.filter(it => it.x < cols.sets - 4));
                    if (label && !/^(esercizi?o?|exercises?|nome)\b/i.test(label)) out.push(GROUP_MARK + label);
                    return;
                }

                if (!cols) { out.push(joinItems(items)); return; }

                const nameItems = items.filter(it => it.x < cols.sets - 4);
                if (nameItems.length && nameItems.every(it => it.struck)) return; // riga barrata

                const notesStart = cols.notes ?? (cols.load !== null ? cols.load + (cols.load - cols.rest) * 0.75 : Infinity);
                const fields = { name: [], sets: [], reps: [], rest: [], load: [], notes: [] };
                items.forEach(it => {
                    let f;
                    if (it.x < cols.sets - 4) f = 'name';
                    else if (cols.reps !== null && it.x < cols.reps - 4) f = 'sets';
                    else if (it.x < cols.rest - 4) f = cols.reps !== null ? 'reps' : 'sets';
                    else if (cols.load !== null && it.x < cols.load - 4) f = 'rest';
                    else if (cols.load === null && it.x < notesStart - 4) f = 'rest';
                    else if (cols.load !== null && it.x < notesStart - 4) f = 'load';
                    else f = 'notes';
                    fields[f].push(it);
                });
                const txt = {};
                Object.keys(fields).forEach(k => {
                    const t = joinItems(fields[k]);
                    txt[k] = /[a-z0-9à-ü]/i.test(t) ? t : '';
                });
                const loadValue = txt.load.replace(/^(peso|carico)\s*:?\s*/i, '');
                if (!txt.sets && !txt.reps && !txt.rest && !loadValue && !txt.notes) {
                    if (txt.name) out.push(GROUP_MARK + txt.name);
                    return;
                }
                out.push(FIELD_SEP + [txt.name, txt.sets, txt.reps, txt.rest, txt.load, txt.notes].join(FIELD_SEP));
            });
        }
        return out.join('\n');
    }

    fileInput.addEventListener('change', async e => {
        const file = e.target.files[0];
        fileInput.value = '';
        if (!file) return;
        const ext = file.name.split('.').pop().toLowerCase();
        showLoading('Estrazione testo dal file...');
        try {
            if (ext === 'pdf' || file.type === 'application/pdf') {
                const text = await extractPdfText(await file.arrayBuffer());
                if (!text.trim()) throw new Error("Il PDF sembra vuoto o è una scansione senza testo selezionabile.");
                loadingText.textContent = 'Sto organizzando la scheda...';
                processText(text);
            } else if (['txt', 'csv', 'md', 'text'].includes(ext) || file.type.startsWith('text/')) {
                const text = await file.text();
                processText(text, ext === 'csv');
            } else {
                throw new Error('Formato non supportato: usa un file .txt o .pdf');
            }
        } catch (err) {
            console.error(err);
            hideLoading();
            showMessage(err.message || 'Impossibile leggere il file.', true);
        }
    });

    // --- INCOLLA TESTO ---
    pasteBtn.onclick = () => { show(pasteModal); setTimeout(() => pasteArea.focus(), 50); };
    closePasteBtn.onclick = () => hide(pasteModal);
    confirmPasteBtn.onclick = () => {
        const text = pasteArea.value;
        hide(pasteModal);
        processText(text);
        if (appContainer.classList.contains('hidden') === false) pasteArea.value = '';
    };

    // --- DEMO ---
    demoBtn.onclick = () => {
        processText(`
SETTIMANA 1
Giorno 1 (Petto)
Panca Piana 4x8-10 rec 90s (scendere lenti)
Croci con manubri 3x12 rec 60
Dip alle parallele 3xmax rec 2'
Giorno 2 (Gambe)
Squat 5x5 rec 2 min
Pressa 4 serie da 10 recupero 1'30"
Plank 3x45s rec 30s
SETTIMANA 2
Giorno 1 (Forza)
Stacchi 5x3 rec 3 min (usa cintura)
`);
    };

    resetBtn.onclick = () => {
        stopRestTimer();
        releaseWakeLock();
        closeSidebar();
        hide(appContainer);
        show(uploadContainer, null);
        resetBtn.classList.add('hidden');
        menuBtn.classList.add('hidden');
        loadSavedBtn.classList.toggle('hidden', !loadSectionsFromStorage());
    };

    // --- VIDEO ---
    function openVideo(videoId) {
        if (!videoId) return;
        if (!navigator.onLine) { showMessage('Serve una connessione per vedere il video.', true); return; }
        const isUrl = /^https?:\/\//i.test(videoId);
        videoFrame.src = isUrl ? videoId : `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&playsinline=1`;
        show(videoModal);
    }
    closeVideoBtn.onclick = () => { hide(videoModal); videoFrame.src = ''; };

    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        if (!videoModal.classList.contains('hidden')) closeVideoBtn.onclick();
        hide(pasteModal); hide(iosModal); closeSidebar();
    });

    // --- INSTALLAZIONE PWA ---
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    let deferredPrompt = null;

    window.addEventListener('beforeinstallprompt', e => {
        e.preventDefault();
        deferredPrompt = e;
        installBtn.classList.remove('hidden');
    });
    window.addEventListener('appinstalled', () => { installBtn.classList.add('hidden'); deferredPrompt = null; });
    if (isIOS && !isStandalone) installBtn.classList.remove('hidden');

    installBtn.onclick = async () => {
        if (deferredPrompt) {
            deferredPrompt.prompt();
            await deferredPrompt.userChoice.catch(() => {});
            deferredPrompt = null;
            installBtn.classList.add('hidden');
        } else if (isIOS) {
            show(iosModal);
        }
    };
    closeIosBtn.onclick = () => hide(iosModal);

    // --- SERVICE WORKER (offline + aggiornamenti) ---
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
        let refreshing = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (refreshing) return;
            refreshing = true;
            location.reload();
        });
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
                const offerUpdate = worker => {
                    show(updateBanner);
                    updateBanner.querySelector('span').textContent = 'Nuova versione disponibile.';
                    updateBtn.onclick = () => worker.postMessage({ type: 'SKIP_WAITING' });
                };
                if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
                reg.addEventListener('updatefound', () => {
                    const nw = reg.installing;
                    if (!nw) return;
                    nw.addEventListener('statechange', () => {
                        if (nw.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(nw);
                    });
                });
            }).catch(err => console.warn('Service worker non registrato:', err));
        });
    }

    // --- VERSIONE E COPYRIGHT ---
    const APP_VERSION = self.APP_VERSION || '';
    const yearNow = String(new Date().getFullYear());
    const startYear = self.APP_COPYRIGHT_YEAR || yearNow;
    const years = startYear < yearNow ? `${startYear}–${yearNow}` : startYear;
    document.querySelectorAll('.app-credits').forEach(el => {
        el.innerHTML = `<p>© ${escapeHtml(years)} ${escapeHtml(self.APP_COPYRIGHT_OWNER || 'GymAI')}. Tutti i diritti riservati.</p>`
            + (APP_VERSION ? `<p class="mt-1">Versione ${escapeHtml(APP_VERSION)}</p>` : '');
    });

    // --- AVVIO: riapre direttamente l'ultima scheda ---
    const saved = loadSectionsFromStorage();
    if (saved) {
        loadSavedBtn.classList.remove('hidden');
        setsProgress = loadProgress();
        const pos = loadJSON(STORAGE_KEYS.position, { s: 0, d: 0 }) || {};
        renderSections(saved, pos.s, pos.d);
    }

    // Esposto per i test
    window.__gym = { parseWorkoutTextLocally, parseExerciseLine, parseRestToSeconds };
})();
