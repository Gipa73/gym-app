/* GymApp - logica dell'app (funziona interamente nel browser, anche offline) */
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
        loadingOverlay = $('loadingOverlay'), loadingText = $('loadingText'),
        menuBtn = $('menuBtn'), sidebar = $('sidebar'), sidebarOverlay = $('sidebarOverlay'),
        closeSidebarBtn = $('closeSidebarBtn'), sectionsList = $('sectionsList'), loadSavedBtn = $('loadSavedBtn'),
        restTimerBar = $('restTimerBar'), restTimerDisplay = $('restTimerDisplay'), restTimerExName = $('restTimerExName'),
        restTimerProgress = $('restTimerProgress'), restTimerSkip = $('restTimerSkip'), restTimerAdd15 = $('restTimerAdd15'),
        resetDayBtn = $('resetDayBtn'), pasteBtn = $('pasteBtn'), pasteModal = $('pasteModal'), pasteArea = $('pasteArea'),
        confirmPasteBtn = $('confirmPasteBtn'), closePasteBtn = $('closePasteBtn'), installBtn = $('installBtn'),
        iosModal = $('iosModal'), closeIosBtn = $('closeIosBtn'), updateBanner = $('updateBanner'), updateBtn = $('updateBtn'),
        updateText = $('updateText'), updateLaterBtn = $('updateLaterBtn'), supportModal = $('supportModal'), closeSupportBtn = $('closeSupportBtn');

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
    // Sicurezza: i dati salvati (anche da backup o PDF importati) vengono ripuliti a ogni lettura.
    // Nelle stringhe non possono esserci < o >, quindi nessun tag HTML può finire nella pagina.
    function sanitizeData(value, depth = 0) {
        if (depth > 12) return null;
        if (typeof value === 'string') return value.replace(/[<>]/g, '').slice(0, 5000);
        if (typeof value === 'number') return isFinite(value) ? value : 0;
        if (Array.isArray(value)) return value.slice(0, 5000).map(v => sanitizeData(v, depth + 1));
        if (value && typeof value === 'object') {
            const out = {};
            Object.keys(value).slice(0, 5000).forEach(k => {
                if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
                out[k.replace(/[<>]/g, '')] = sanitizeData(value[k], depth + 1);
            });
            return out;
        }
        return value === undefined ? null : value;
    }
    function loadJSON(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? sanitizeData(JSON.parse(raw)) : fallback;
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
            localStorage.removeItem('gym_plan'); // scheda importata: niente piano generato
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
        $('shareBtn').classList.remove('hidden');
        menuBtn.classList.toggle('hidden', sectionsData.length <= 1);

        currentSectionIndex = Math.min(Math.max(0, sectionIdx | 0), sectionsData.length - 1);
        const days = sectionsData[currentSectionIndex].days;
        currentDayIndex = Math.min(Math.max(0, dayIdx | 0), days.length - 1);

        renderSidebar();
        renderDay();
        renderPlanBanner();
        requestWakeLock();
        prefetchLibraryImages();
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

            const media = getMediaState(ex);
            const thumbHtml = media.thumb
                ? `<button type="button" class="media-open flex-shrink-0 w-16 h-16 rounded-xl overflow-hidden ${media.thumbIsLibrary ? 'bg-white' : 'bg-gray-900'} border border-gray-700 relative" aria-label="Vedi esecuzione di ${escapeHtml(ex.name)}">
                        <img src="${escapeHtml(media.thumb)}" alt="" loading="lazy" class="w-full h-full ${media.thumbIsLibrary ? 'object-contain' : 'object-cover'}">
                        ${media.hasVideo ? '<span class="absolute inset-0 flex items-center justify-center bg-black bg-opacity-30 text-white"><i class="fas fa-play"></i></span>' : ''}
                    </button>`
                : '';
            const mediaBtnHtml = media.hasVideo && !media.thumb
                ? `<button type="button" class="media-open w-10 h-10 rounded-full bg-gym-gold bg-opacity-10 flex-shrink-0 flex items-center justify-center text-gym-gold border border-gym-gold border-opacity-30 hover:bg-gym-gold hover:text-black transition duration-300 shadow-gold" aria-label="Guarda video esecuzione"><i class="fas fa-play ml-1"></i></button>`
                : `<button type="button" class="media-open w-10 h-10 rounded-full flex-shrink-0 flex items-center justify-center text-gray-500 border border-gray-700 hover:text-gym-gold hover:border-gym-gold transition duration-300" aria-label="Foto e video di ${escapeHtml(ex.name)}"><i class="fas fa-photo-film"></i></button>`;

            card.innerHTML = `<div class="flex items-start gap-3">
                    ${thumbHtml}
                    <div class="min-w-0 flex-1">
                        <h3 class="text-lg font-bold text-white leading-tight break-words">${escapeHtml(ex.name)}</h3>
                        <p class="text-sm text-gray-400 mt-2 flex flex-wrap gap-x-4 gap-y-1">${meta.join('')}</p>
                        ${ex.notes ? `<p class="text-xs text-gym-goldLight italic mt-2 opacity-80"><i class="fas fa-info-circle mr-1"></i> ${escapeHtml(ex.notes)}</p>` : ''}
                    </div>
                    ${mediaBtnHtml}
                </div>`;
            card.querySelectorAll('.media-open').forEach(b => b.addEventListener('click', () => openMedia(ex)));

            const logRow = buildLogRow(ex);
            if (logRow) card.appendChild(logRow);
            const iv = !logRow ? intervalFromExercise(ex) : null;
            if (iv) {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'mt-4 w-full px-4 py-2.5 rounded-xl border border-gym-gold text-gym-gold text-sm font-bold hover:bg-gym-gold hover:text-black transition';
                b.innerHTML = `<i class="fas fa-stopwatch mr-1"></i> Avvia timer · ${iv.rounds} × ${iv.work}"${iv.rest ? ` / ${iv.rest}" pausa` : ''}`;
                b.onclick = () => openIntervalSetup(Object.assign({ prep: 10 }, iv));
                card.appendChild(b);
            }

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
                    if (nowDone) {
                        markSessionStart();
                        if (logRow) {
                            const { w, r } = logRow.read();
                            lastInputs[exKey(ex)] = { w: logRow.querySelector('.log-w').value.trim(), r: logRow.querySelector('.log-r').value.trim() };
                            saveJSON(INPUTS_KEY, lastInputs);
                            if (logSet(ex, i, w, r)) {
                                showToast(`🏆 Nuovo record: ${ex.name} ${fmtKg(w)}`);
                                if (navigator.vibrate) navigator.vibrate([80, 40, 80, 40, 160]);
                            }
                        }
                    } else if (logRow) {
                        unlogSet(ex, i);
                    }
                    const nf = buildFinishButton(day);
                    finishEl.replaceWith(nf);
                    finishEl = nf;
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
        let finishEl = buildFinishButton(day);
        dayContainer.appendChild(finishEl);
        routineContainer.appendChild(dayContainer);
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
                else if (fn === O.constructPath && typeof args[0] === 'number' && Array.isArray(args[1])) {
                    // pdf.js 5+: [operazione di disegno, [percorso], limiti]; percorso = sequenza piatta
                    // 0 moveTo(x,y) · 1 lineTo(x,y) · 2 curveTo(6 numeri) · 3 quadraticCurveTo(4) · 4 closePath
                    for (const path of args[1]) {
                        if (!path) continue;
                        let k = 0, cur = null, start = null;
                        while (k < path.length) {
                            const op = path[k++];
                            if (op === 0) { cur = start = pt(path[k], path[k + 1]); k += 2; }
                            else if (op === 1) { const nx = pt(path[k], path[k + 1]); if (cur) addSeg(cur, nx); cur = nx; k += 2; }
                            else if (op === 2) { cur = pt(path[k + 4], path[k + 5]); k += 6; }
                            else if (op === 3) { cur = pt(path[k + 2], path[k + 3]); k += 4; }
                            else if (op === 4) { if (cur && start) addSeg(cur, start); cur = start; }
                            else break; // formato sconosciuto
                        }
                    }
                }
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

    // pdf.js 6 (versione corrente, senza la vulnerabilità CVE-2024-4367): caricato solo quando serve
    let pdfjsPromise = null;
    function loadPdfjs() {
        if (!pdfjsPromise) {
            pdfjsPromise = import(new URL('vendor/pdfjs/pdf.min.js', document.baseURI).href).then(mod => {
                mod.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.js', document.baseURI).href;
                return mod;
            }).catch(err => { pdfjsPromise = null; throw new Error('Lettore PDF non disponibile: ricarica la pagina e riprova.'); });
        }
        return pdfjsPromise;
    }

    async function extractPdfText(arrayBuffer) {
        const pdfjsLib = await loadPdfjs();
        const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer), enableXfa: false, isEvalSupported: false }).promise;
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
            } else if (ext === 'json' || file.type === 'application/json') {
                hideLoading();
                if (file.size > 400 * 1024 * 1024) throw new Error('File troppo grande.');
                let obj;
                try { obj = JSON.parse(await file.text()); } catch (e) { throw new Error('File non valido.'); }
                if (obj && obj.kind === 'scheda') importSharedScheda(obj);
                else if (obj && (obj.storage || obj.encrypted)) importBackup(file);
                else throw new Error('Questo file non è una scheda né un backup di GymApp.');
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
        $('shareBtn').classList.add('hidden');
        menuBtn.classList.add('hidden');
        loadSavedBtn.classList.toggle('hidden', !loadSectionsFromStorage());
    };

    // --- FOTO E VIDEO DEGLI ESERCIZI ---
    // 1) immagini di riferimento incluse nell'app (riconosciute dal nome)
    // 2) i tuoi media: foto/video dal telefono o link YouTube, salvati sul dispositivo (IndexedDB)

    const MediaStore = (() => {
        let dbPromise = null;
        const open = () => dbPromise || (dbPromise = new Promise((resolve, reject) => {
            if (!('indexedDB' in window)) { reject(new Error('Archivio non disponibile')); return; }
            const req = indexedDB.open('gymai-media', 2);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains('media')) db.createObjectStore('media');
                if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos'); // foto dei progressi
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        }));
        const run = async (mode, fn, store = 'media') => {
            const db = await open();
            return new Promise((resolve, reject) => {
                const tx = db.transaction(store, mode);
                const req = fn(tx.objectStore(store));
                tx.oncomplete = () => resolve(req ? req.result : undefined);
                tx.onerror = () => reject(tx.error);
                tx.onabort = () => reject(tx.error || new Error('Salvataggio annullato'));
            });
        };
        return {
            put: (key, value) => run('readwrite', st => st.put(value, key)),
            del: key => run('readwrite', st => st.delete(key)),
            putPhoto: (key, value) => run('readwrite', st => st.put(value, key), 'photos'),
            delPhoto: key => run('readwrite', st => st.delete(key), 'photos'),
            async photos() {
                const db = await open();
                return new Promise((resolve, reject) => {
                    const out = [];
                    const req = db.transaction('photos').objectStore('photos').openCursor();
                    req.onsuccess = () => { const c = req.result; if (c) { if (c.value && c.value.blob) out.push({ key: c.key, value: c.value }); c.continue(); } else resolve(out); };
                    req.onerror = () => reject(req.error);
                });
            },
            async loadAll() {
                const db = await open();
                return new Promise((resolve, reject) => {
                    const map = new Map();
                    const req = db.transaction('media').objectStore('media').openCursor();
                    req.onsuccess = () => {
                        const c = req.result;
                        if (c) { map.set(c.key, c.value); c.continue(); } else resolve(map);
                    };
                    req.onerror = () => reject(req.error);
                });
            }
        };
    })();

    let customMedia = new Map();   // chiave (nome normalizzato) -> { kind: 'file'|'youtube', blob, mime, ytId }
    const objectUrls = new Map();  // chiave -> URL del file

    const lib = self.GymLibrary;
    const mediaKey = ex => (lib ? lib.normalize(ex.name) : String(ex.name).toLowerCase().trim());
    const libraryFor = ex => (lib ? lib.findExerciseImages(ex.name) : null);

    function fileUrl(key) {
        const rec = customMedia.get(key);
        if (!rec || rec.kind !== 'file' || !rec.blob) return '';
        if (!objectUrls.has(key)) objectUrls.set(key, URL.createObjectURL(rec.blob));
        return objectUrls.get(key);
    }
    function forgetUrl(key) {
        if (objectUrls.has(key)) { URL.revokeObjectURL(objectUrls.get(key)); objectUrls.delete(key); }
    }

    function extractYouTubeId(text) {
        const s = String(text || '').trim();
        const m = s.match(YOUTUBE_REGEX);
        if (m) return m[1];
        return /^[\w-]{11}$/.test(s) ? s : '';
    }

    // Fonti disponibili per un esercizio, in ordine di priorità
    function getSources(ex) {
        const key = mediaKey(ex);
        const rec = customMedia.get(key);
        const sources = [];
        if (rec && rec.kind === 'file') {
            const isVideo = (rec.mime || '').startsWith('video/');
            sources.push({ type: isVideo ? 'video' : 'image', label: isVideo ? 'Il tuo video' : 'La tua foto', url: fileUrl(key), custom: true });
        }
        if (rec && rec.kind === 'youtube') sources.push({ type: 'youtube', label: 'Il tuo video YouTube', ytId: rec.ytId, custom: true });
        if (ex.videoId) {
            const id = extractYouTubeId(ex.videoId) || ex.videoId;
            if (!rec || rec.ytId !== id) sources.push({ type: 'youtube', label: 'Video della scheda', ytId: id });
        }
        const libInfo = libraryFor(ex);
        if (libInfo) sources.push({ type: 'library', label: 'Esecuzione', images: libInfo.images, muscles: libInfo.muscles });
        return sources;
    }

    function getMediaState(ex) {
        const sources = getSources(ex);
        const customImage = sources.find(src => src.type === 'image');
        const library = sources.find(src => src.type === 'library');
        return {
            thumb: customImage ? customImage.url : (library ? library.images[0] : ''),
            thumbIsLibrary: !customImage && !!library,
            hasVideo: sources.some(src => src.type === 'video' || src.type === 'youtube')
        };
    }

    // Modale
    const mediaModal = $('mediaModal'), mediaTitle = $('mediaTitle'), mediaTabs = $('mediaTabs'), mediaStage = $('mediaStage'),
        mediaInfo = $('mediaInfo'), mediaFileInput = $('mediaFileInput'), mediaLinkBtn = $('mediaLinkBtn'),
        mediaLinkForm = $('mediaLinkForm'), mediaLinkInput = $('mediaLinkInput'), mediaLinkSave = $('mediaLinkSave'),
        mediaSearchBtn = $('mediaSearchBtn'), mediaRemoveBtn = $('mediaRemoveBtn'), mediaMsg = $('mediaMsg'), closeMediaBtn = $('closeMediaBtn');
    let mediaExercise = null, mediaSourceIndex = 0, flipTimer = null;

    function mediaMessage(text, isError = false) {
        mediaMsg.textContent = text;
        mediaMsg.className = `text-xs mt-3 text-center ${isError ? 'text-red-400' : 'text-green-400'}`;
    }

    function stopStage() {
        clearInterval(flipTimer); flipTimer = null;
        mediaStage.querySelectorAll('video').forEach(v => v.pause());
        mediaStage.innerHTML = '';
    }

    function renderMedia() {
        stopStage();
        const ex = mediaExercise;
        const sources = getSources(ex);
        mediaTitle.textContent = ex.name;
        mediaRemoveBtn.classList.toggle('hidden', !customMedia.has(mediaKey(ex)));

        mediaTabs.innerHTML = '';
        mediaTabs.classList.toggle('hidden', sources.length <= 1);
        if (mediaSourceIndex >= sources.length) mediaSourceIndex = 0;
        sources.forEach((src, i) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = `px-3 py-1 rounded-full text-xs font-bold border transition ${i === mediaSourceIndex ? 'bg-gym-gold text-black border-gym-gold' : 'border-gray-700 text-gray-300 hover:border-gym-gold'}`;
            b.textContent = src.label;
            b.onclick = () => { mediaSourceIndex = i; renderMedia(); };
            mediaTabs.appendChild(b);
        });

        const src = sources[mediaSourceIndex];
        mediaInfo.textContent = '';
        mediaStage.className = 'w-full aspect-video rounded-xl overflow-hidden border border-gym-gold border-opacity-30 flex items-center justify-center relative bg-gray-900';

        if (!src) {
            mediaStage.innerHTML = `<div class="text-center text-gray-400 text-sm p-6"><i class="fas fa-photo-film text-3xl text-gym-gold opacity-60 mb-3 block"></i>Nessuna immagine per questo esercizio.<br>Aggiungi una foto o un video dal telefono, oppure un link YouTube.</div>`;
            return;
        }
        if (src.type === 'library') {
            mediaStage.classList.replace('bg-gray-900', 'bg-white');
            mediaStage.innerHTML = src.images.map((u, i) =>
                `<img src="${escapeHtml(u)}" alt="${i === 0 ? 'Posizione iniziale' : 'Posizione finale'}" class="absolute inset-0 w-full h-full object-contain transition-opacity duration-500 ${i === 0 ? 'opacity-100' : 'opacity-0'}">`).join('')
                + `<span class="flip-label absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black bg-opacity-60 text-white text-xs">Inizio</span>`;
            const imgs = mediaStage.querySelectorAll('img'), label = mediaStage.querySelector('.flip-label');
            let k = 0;
            flipTimer = setInterval(() => {
                k = 1 - k;
                imgs[0].classList.toggle('opacity-0', k === 1); imgs[0].classList.toggle('opacity-100', k === 0);
                imgs[1].classList.toggle('opacity-0', k === 0); imgs[1].classList.toggle('opacity-100', k === 1);
                label.textContent = k === 0 ? 'Inizio' : 'Fine';
            }, 1200);
            mediaInfo.innerHTML = (src.muscles.length ? `<i class="fas fa-bullseye text-gym-gold mr-1"></i> Muscoli: <span class="text-white">${escapeHtml(src.muscles.join(', '))}</span><br>` : '')
                + `<span class="text-gray-500">Immagine indicativa · Free Exercise DB (pubblico dominio)</span>`;
        } else if (src.type === 'image') {
            mediaStage.innerHTML = `<img src="${escapeHtml(src.url)}" alt="" class="w-full h-full object-contain">`;
        } else if (src.type === 'video') {
            mediaStage.innerHTML = `<video src="${escapeHtml(src.url)}" class="w-full h-full object-contain bg-black" controls playsinline loop autoplay muted></video>`;
        } else if (src.type === 'youtube') {
            if (!navigator.onLine) {
                mediaStage.innerHTML = `<div class="text-center text-gray-400 text-sm p-6"><i class="fas fa-wifi text-3xl text-gym-gold opacity-60 mb-3 block"></i>Serve una connessione per vedere il video YouTube.</div>`;
            } else {
                mediaStage.innerHTML = `<iframe class="w-full h-full" src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(src.ytId)}?playsinline=1&rel=0" title="Video esecuzione" frameborder="0" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
            }
        }
    }

    function openMedia(ex) {
        mediaExercise = ex;
        mediaSourceIndex = 0;
        mediaMsg.textContent = '';
        hide(mediaLinkForm);
        mediaLinkInput.value = '';
        renderMedia();
        show(mediaModal);
    }
    function closeMedia() {
        stopStage();
        hide(mediaModal);
        mediaExercise = null;
    }
    closeMediaBtn.onclick = closeMedia;

    async function saveCustom(record) {
        const key = mediaKey(mediaExercise);
        try {
            await MediaStore.put(key, record);
            forgetUrl(key);
            customMedia.set(key, record);
            mediaSourceIndex = 0;
            renderMedia();
            renderDay();
            mediaMessage('Salvato sul telefono: vale per questo esercizio in tutte le schede.');
        } catch (e) {
            console.error(e);
            mediaMessage(/quota/i.test(String(e && (e.name || e.message))) ? 'Spazio esaurito sul telefono: prova con un video più corto.' : 'Non riesco a salvare il file su questo dispositivo.', true);
        }
    }

    mediaFileInput.addEventListener('change', async () => {
        const file = mediaFileInput.files[0];
        mediaFileInput.value = '';
        if (!file || !mediaExercise) return;
        if (!/^(image|video)\//.test(file.type)) { mediaMessage('Scegli una foto o un video.', true); return; }
        if (file.size > 200 * 1024 * 1024) { mediaMessage('Il file supera 200 MB: scegline uno più leggero.', true); return; }
        mediaMessage('Salvataggio in corso...');
        await saveCustom({ kind: 'file', blob: file, mime: file.type, name: file.name, savedAt: Date.now() });
    });

    mediaLinkBtn.onclick = () => { mediaLinkForm.classList.toggle('hidden'); mediaLinkForm.classList.toggle('flex'); mediaLinkInput.focus(); };
    mediaLinkSave.onclick = async () => {
        const id = extractYouTubeId(mediaLinkInput.value);
        if (!id) { mediaMessage('Link non valido: incolla un link di YouTube (youtube.com o youtu.be).', true); return; }
        hide(mediaLinkForm);
        await saveCustom({ kind: 'youtube', ytId: id, savedAt: Date.now() });
    };
    mediaSearchBtn.onclick = () => {
        if (!mediaExercise) return;
        if (!navigator.onLine) { mediaMessage('Serve una connessione per cercare su YouTube.', true); return; }
        window.open(`https://www.youtube.com/results?search_query=${encodeURIComponent(mediaExercise.name + ' esecuzione')}`, '_blank', 'noopener');
    };
    mediaRemoveBtn.onclick = async () => {
        const key = mediaKey(mediaExercise);
        try {
            await MediaStore.del(key);
            forgetUrl(key);
            customMedia.delete(key);
            mediaSourceIndex = 0;
            renderMedia();
            renderDay();
            mediaMessage('Rimosso.');
        } catch (e) { mediaMessage('Non riesco a rimuoverlo.', true); }
    };

    // Scarica in anticipo le immagini della scheda, così sono disponibili anche offline
    function prefetchLibraryImages() {
        if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller || !navigator.onLine) return;
        const urls = new Set();
        sectionsData.forEach(sec => sec.days.forEach(d => d.exercises.forEach(ex => {
            const info = libraryFor(ex);
            if (info) info.images.forEach(u => urls.add(u));
        })));
        const list = [...urls];
        const next = () => {
            const u = list.shift();
            if (!u) return;
            fetch(u).catch(() => {}).finally(() => setTimeout(next, 50));
        };
        setTimeout(next, 1500);
    }

    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        if (!mediaModal.classList.contains('hidden')) closeMedia();
        if (!sheetModal.classList.contains('hidden')) closeSheet();
        hide(pasteModal); hide(iosModal); hide(supportModal); closeSidebar();
    });

    // =====================================================================
    // --- FINESTRA A SCORRIMENTO (riusata da storico, progressi, generatore, guida) ---
    const sheetModal = $('sheetModal'), sheetTitle = $('sheetTitle'), sheetBody = $('sheetBody'), closeSheetBtn = $('closeSheetBtn');
    let sheetOnClose = null;
    function openSheet(title, html, onClose) {
        sheetTitle.textContent = title;
        sheetBody.innerHTML = html;
        sheetBody.scrollTop = 0;
        sheetOnClose = onClose || null;
        show(sheetModal);
        return sheetBody;
    }
    function closeSheet() {
        hide(sheetModal);
        const cb = sheetOnClose; sheetOnClose = null;
        if (cb) cb();
    }
    closeSheetBtn.onclick = closeSheet;
    sheetModal.addEventListener('click', e => { if (e.target === sheetModal) closeSheet(); });

    const pad2 = n => String(n).padStart(2, '0');
    const dayStr = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
    const fmtDay = s => { const [y, m, d] = s.split('-').map(Number); return `${d} ${MONTHS[m - 1].slice(0, 3)}`; };
    const fmtKg = n => `${String(Math.round(n * 10) / 10).replace('.', ',')} kg`;
    const num = v => { const n = parseFloat(String(v || '').replace(',', '.')); return isFinite(n) ? n : 0; };

    // --- REGISTRO PESI ---
    const LOG_KEY = 'gym_log', SESS_KEY = 'gym_sessions', BODY_KEY = 'gym_bodyweight', PLAN_KEY = 'gym_plan',
        INPUTS_KEY = 'gym_last_inputs', START_KEY = 'gym_session_start', GOAL_KEY = 'gym_weekly_goal', ONBOARD_KEY = 'gym_onboarded';
    let workoutLog = loadJSON(LOG_KEY, {}) || {};
    let lastInputs = loadJSON(INPUTS_KEY, {}) || {};
    const exKey = ex => (self.GymLibrary ? self.GymLibrary.normalize(ex.name) : String(ex.name).toLowerCase().trim());
    const dayCtx = () => `${currentSectionIndex}-${currentDayIndex}`;
    const isLoggable = ex => !/min|sec|\d\s*s\b|"/i.test(ex.reps || '') && !/^cardio/i.test(ex.name);
    const plannedReps = ex => { const m = String(ex.reps || '').match(/\d+/); return m ? m[0] : ''; };

    function bestBefore(key, before) {
        return (workoutLog[key] || []).filter(e => e.d < before && e.w > 0).reduce((m, e) => Math.max(m, e.w), 0);
    }
    function lastSession(key, before) {
        const entries = (workoutLog[key] || []).filter(e => e.d < before);
        if (!entries.length) return null;
        const last = entries.reduce((a, e) => (e.d > a ? e.d : a), '');
        return { d: last, sets: entries.filter(e => e.d === last).sort((a, b) => a.s - b.s) };
    }
    function logSet(ex, setIdx, w, r) {
        const key = exKey(ex), today = dayStr(), ctx = dayCtx();
        const list = (workoutLog[key] = (workoutLog[key] || []).filter(e => !(e.d === today && e.s === setIdx && e.c === ctx)));
        const prevBest = bestBefore(key, today);
        list.push({ t: Date.now(), d: today, s: setIdx, w, r, c: ctx });
        saveJSON(LOG_KEY, workoutLog);
        return prevBest > 0 && w > prevBest && !list.some(e => e.d === today && e.w >= w && e.s !== setIdx);
    }
    function unlogSet(ex, setIdx) {
        const key = exKey(ex), today = dayStr(), ctx = dayCtx();
        if (!workoutLog[key]) return;
        workoutLog[key] = workoutLog[key].filter(e => !(e.d === today && e.s === setIdx && e.c === ctx));
        saveJSON(LOG_KEY, workoutLog);
    }
    function markSessionStart() {
        const starts = loadJSON(START_KEY, {}) || {};
        const ctx = dayCtx();
        if (!starts[ctx] || starts[ctx].d !== dayStr()) { starts[ctx] = { d: dayStr(), t: Date.now() }; saveJSON(START_KEY, starts); }
    }

    // Riga "peso / ripetizioni / ultima volta" dentro la card
    function buildLogRow(ex) {
        if (!isLoggable(ex)) return null;
        const key = exKey(ex), today = dayStr();
        const inp = lastInputs[key] || {};
        const last = lastSession(key, today);
        const best = bestBefore(key, today + '~');
        const row = document.createElement('div');
        row.className = 'mt-4 flex items-end gap-2 flex-wrap';
        const lastText = last
            ? `Ultima (${fmtDay(last.d)}): ${last.sets.map(s => s.w ? `${String(s.w).replace('.', ',')}×${s.r || '?'}` : `${s.r || '?'} rip`).join(' · ')}`
            : 'Prima volta: scrivi il peso che usi';
        row.innerHTML = `
            <label class="flex flex-col text-xs text-gray-500">Peso
                <span class="flex items-center gap-1 mt-1"><input type="text" inputmode="decimal" class="log-w w-16 bg-gym-dark border border-gray-700 rounded-lg px-2 py-1.5 text-white text-sm focus:border-gym-gold focus:outline-none" value="${escapeHtml(inp.w || '')}" placeholder="0" aria-label="Peso in kg per ${escapeHtml(ex.name)}"><span class="text-gray-500">kg</span></span>
            </label>
            <label class="flex flex-col text-xs text-gray-500">Rip.
                <input type="text" inputmode="numeric" class="log-r mt-1 w-12 bg-gym-dark border border-gray-700 rounded-lg px-2 py-1.5 text-white text-sm focus:border-gym-gold focus:outline-none" value="${escapeHtml(inp.r || plannedReps(ex))}" aria-label="Ripetizioni fatte per ${escapeHtml(ex.name)}">
            </label>
            <button type="button" class="log-history ml-auto flex items-center gap-1 text-xs text-gray-400 hover:text-gym-gold px-2 py-1.5 rounded-lg border border-gray-800 hover:border-gym-gold transition" aria-label="Storico di ${escapeHtml(ex.name)}"><i class="fas fa-chart-line"></i> Storico</button>
            <p class="w-full text-xs text-gray-500 mt-1">${escapeHtml(lastText)}${best ? ` · <span class="text-gym-goldLight"><i class="fas fa-trophy text-gym-gold"></i> ${escapeHtml(fmtKg(best))}</span>` : ''}</p>`;
        const save = () => {
            lastInputs[key] = { w: row.querySelector('.log-w').value.trim(), r: row.querySelector('.log-r').value.trim() };
            saveJSON(INPUTS_KEY, lastInputs);
        };
        row.querySelectorAll('input').forEach(i => i.addEventListener('change', save));
        row.querySelector('.log-history').onclick = () => openHistory(ex);
        row.read = () => ({ w: num(row.querySelector('.log-w').value), r: parseInt(row.querySelector('.log-r').value, 10) || 0 });
        return row;
    }

    // --- GRAFICO A LINEA (una serie, con tooltip al tocco) ---
    function lineChart(points, unit, emptyText) {
        const wrap = document.createElement('div');
        wrap.className = 'relative';
        if (points.length < 2) {
            const p = document.createElement('p');
            p.className = 'text-xs text-gray-500 py-4 text-center';
            p.textContent = emptyText || 'Il grafico compare dal secondo allenamento registrato.';
            wrap.appendChild(p);
            return wrap;
        }
        const W = 320, H = 150, L = 34, R = 10, T = 12, B = 24;
        const ys = points.map(p => p.y);
        let min = Math.min(...ys), max = Math.max(...ys);
        if (min === max) { min -= 1; max += 1; }
        const padY = (max - min) * 0.15; min -= padY; max += padY;
        if (max - min >= 4) { min = Math.floor(min); max = Math.ceil(max); if ((max - min) % 2) max += 1; } // tacche intere
        const x = i => L + (i * (W - L - R)) / (points.length - 1);
        const y = v => T + (1 - (v - min) / (max - min)) * (H - T - B);
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        svg.setAttribute('class', 'w-full h-auto');
        svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', `Andamento: da ${points[0].y} a ${points[points.length - 1].y} ${unit}`);
        const el = (tag, attrs) => { const n = document.createElementNS(ns, tag); Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v)); svg.appendChild(n); return n; };
        [0, 0.5, 1].forEach(f => {
            const v = min + (max - min) * f, yy = y(v);
            el('line', { x1: L, x2: W - R, y1: yy, y2: yy, stroke: '#333', 'stroke-width': 1 });
            const t = el('text', { x: L - 6, y: yy + 3, 'text-anchor': 'end', fill: '#888', 'font-size': 9 });
            t.textContent = String(Math.round(v * 10) / 10).replace('.', ',');
        });
        [0, points.length - 1].forEach(i => {
            const t = el('text', { x: x(i), y: H - 6, 'text-anchor': i ? 'end' : 'start', fill: '#888', 'font-size': 9 });
            t.textContent = points[i].label;
        });
        el('polyline', { points: points.map((p, i) => `${x(i)},${y(p.y)}`).join(' '), fill: 'none', stroke: '#D4AF37', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
        const dots = points.map((p, i) => el('circle', { cx: x(i), cy: y(p.y), r: 4, fill: '#D4AF37', stroke: '#1a1a1a', 'stroke-width': 2 }));
        const tip = document.createElement('div');
        tip.className = 'hidden absolute pointer-events-none px-2 py-1 rounded-lg bg-black border border-gray-700 text-xs whitespace-nowrap';
        tip.style.transform = 'translate(-50%, -120%)';
        const strong = document.createElement('strong'); strong.className = 'text-white';
        const small = document.createElement('span'); small.className = 'text-gray-400 ml-1';
        tip.append(strong, small);
        const showTip = i => {
            dots.forEach((d, k) => d.setAttribute('r', k === i ? 6 : 4));
            strong.textContent = `${String(points[i].y).replace('.', ',')} ${unit}`;
            small.textContent = points[i].label;
            const rect = svg.getBoundingClientRect();
            tip.style.left = `${(x(i) / W) * rect.width}px`;
            tip.style.top = `${(y(points[i].y) / H) * rect.height}px`;
            tip.classList.remove('hidden');
        };
        const nearest = clientX => {
            const rect = svg.getBoundingClientRect();
            const vx = ((clientX - rect.left) / rect.width) * W;
            let best = 0;
            points.forEach((_, i) => { if (Math.abs(x(i) - vx) < Math.abs(x(best) - vx)) best = i; });
            return best;
        };
        svg.addEventListener('pointermove', e => showTip(nearest(e.clientX)));
        svg.addEventListener('pointerdown', e => showTip(nearest(e.clientX)));
        svg.addEventListener('pointerleave', () => { tip.classList.add('hidden'); dots.forEach(d => d.setAttribute('r', 4)); });
        wrap.append(svg, tip);
        return wrap;
    }

    // --- STORICO DI UN ESERCIZIO ---
    function openHistory(ex) {
        const entries = (workoutLog[exKey(ex)] || []).slice().sort((a, b) => a.t - b.t);
        const byDay = new Map();
        entries.forEach(e => { if (!byDay.has(e.d)) byDay.set(e.d, []); byDay.get(e.d).push(e); });
        const days = [...byDay.entries()];
        const best = entries.reduce((m, e) => Math.max(m, e.w || 0), 0);
        const est1rm = entries.reduce((m, e) => (e.w && e.r && e.r <= 12 ? Math.max(m, e.w * (1 + e.r / 30)) : m), 0);
        const lastDay = days.length ? days[days.length - 1][1] : [];
        const lastVolume = lastDay.reduce((s, e) => s + (e.w || 0) * (e.r || 0), 0);
        const tile = (label, value, hint) => `<div class="bg-gym-dark rounded-xl p-3 border border-gray-800"><p class="text-xs text-gray-500">${label}</p><p class="text-lg font-bold text-white mt-1">${value}</p>${hint ? `<p class="text-[11px] text-gray-500">${hint}</p>` : ''}</div>`;
        const body = openSheet(ex.name, `
            ${entries.length ? `<div class="grid grid-cols-3 gap-2 mb-4">
                ${tile('Record', best ? escapeHtml(fmtKg(best)) : '—')}
                ${tile('Massimale stimato', est1rm ? escapeHtml(fmtKg(Math.round(est1rm * 2) / 2)) : '—', '1 ripetizione')}
                ${tile('Volume ultima', lastVolume ? `${Math.round(lastVolume)} kg` : '—', 'kg × ripetizioni')}
            </div>
            <p class="text-xs text-gray-400 mb-1">Peso massimo per allenamento</p>
            <div class="chart-slot mb-4"></div>
            <p class="text-xs text-gray-400 mb-2">Allenamenti</p>
            <ul class="space-y-2">${days.slice().reverse().slice(0, 20).map(([d, list]) => `<li class="flex justify-between gap-3 text-sm bg-gym-dark rounded-lg px-3 py-2 border border-gray-800"><span class="text-gray-400">${escapeHtml(fmtDay(d))}</span><span class="text-white text-right">${list.sort((a, b) => a.s - b.s).map(e => e.w ? `${String(e.w).replace('.', ',')}×${e.r || '?'}` : `${e.r || '?'} rip`).join(' · ')}</span></li>`).join('')}</ul>
            <p class="text-[11px] text-gray-500 mt-3">Il massimale è stimato con la formula di Epley dalle serie fino a 12 ripetizioni: è indicativo.</p>`
            : '<p class="text-sm text-gray-400">Ancora nessun dato. Scrivi il peso nella card dell\'esercizio e tocca i cerchietti delle serie: qui vedrai record, massimale stimato e grafico.</p>'}`);
        const slot = body.querySelector('.chart-slot');
        if (slot) slot.appendChild(lineChart(days.slice(-12).map(([d, list]) => ({ label: fmtDay(d), y: list.reduce((m, e) => Math.max(m, e.w || 0), 0) })).filter(p => p.y > 0), 'kg'));
    }

    // --- TERMINA ALLENAMENTO ---
    function buildFinishButton(day) {
        const prefix = `${dayCtx()}-`;
        const ticked = Object.keys(setsProgress).filter(k => k.startsWith(prefix)).length;
        const wrap = document.createElement('div');
        wrap.className = 'pt-2';
        wrap.innerHTML = `<button type="button" class="w-full px-6 py-4 rounded-2xl font-bold transition ${ticked ? 'bg-gym-gold text-black shadow-gold' : 'bg-gym-card border border-gray-800 text-gray-500'}"><i class="fas fa-flag-checkered mr-2"></i>Termina allenamento${ticked ? ` · ${ticked} serie` : ''}</button>`;
        wrap.firstElementChild.onclick = () => {
            if (!ticked) { showToast('Segna almeno una serie prima di terminare'); return; }
            finishWorkout(day);
        };
        return wrap;
    }

    function finishWorkout(day) {
        const ctx = dayCtx(), today = dayStr(), prefix = `${ctx}-`;
        const ticked = Object.keys(setsProgress).filter(k => k.startsWith(prefix)).length;
        const starts = loadJSON(START_KEY, {}) || {};
        const start = starts[ctx] && starts[ctx].d === today ? starts[ctx].t : Date.now();
        const minutes = Math.max(1, Math.round((Date.now() - start) / 60000));
        let volume = 0;
        const prs = [];
        day.exercises.forEach(ex => {
            const key = exKey(ex);
            const todays = (workoutLog[key] || []).filter(e => e.d === today && e.c === ctx);
            todays.forEach(e => { volume += (e.w || 0) * (e.r || 0); });
            const maxToday = todays.reduce((m, e) => Math.max(m, e.w || 0), 0);
            const prev = bestBefore(key, today);
            if (prev > 0 && maxToday > prev) prs.push(`${ex.name}: ${fmtKg(maxToday)}`);
        });
        const sessions = loadJSON(SESS_KEY, []) || [];
        const title = day.name;
        const section = sectionsData[currentSectionIndex].sectionName;
        const existing = sessions.findIndex(s => s.d === today && s.ctx === ctx);
        const record = { d: today, ctx, start, end: Date.now(), minutes, title, section, sets: ticked, volume: Math.round(volume), prs };
        if (existing >= 0) sessions[existing] = record; else sessions.push(record);
        saveJSON(SESS_KEY, sessions);
        // Le serie si azzerano per la prossima volta; i pesi restano nello storico
        Object.keys(setsProgress).forEach(k => { if (k.startsWith(prefix)) delete setsProgress[k]; });
        saveProgress();
        delete starts[ctx]; saveJSON(START_KEY, starts);
        stopRestTimer();
        renderDay();
        if (navigator.vibrate) navigator.vibrate([60, 60, 120]);
        const week = weekStats();
        openSheet('Allenamento completato 🎉', `
            <p class="text-gray-300 text-sm mb-4">${escapeHtml(title)} · ${escapeHtml(section)}</p>
            <div class="grid grid-cols-3 gap-2 mb-4">
                <div class="bg-gym-dark rounded-xl p-3 border border-gray-800 text-center"><p class="text-2xl font-bold text-white">${minutes}'</p><p class="text-xs text-gray-500">durata</p></div>
                <div class="bg-gym-dark rounded-xl p-3 border border-gray-800 text-center"><p class="text-2xl font-bold text-white">${ticked}</p><p class="text-xs text-gray-500">serie</p></div>
                <div class="bg-gym-dark rounded-xl p-3 border border-gray-800 text-center"><p class="text-2xl font-bold text-white">${volume >= 1000 ? String(Math.round(volume / 100) / 10).replace('.', ',') + '<span class="text-sm">t</span>' : Math.round(volume) + '<span class="text-sm">kg</span>'}</p><p class="text-xs text-gray-500">sollevati</p></div>
            </div>
            ${prs.length ? `<div class="rounded-xl p-3 border border-gym-gold bg-gym-gold bg-opacity-10 mb-4"><p class="font-bold text-gym-gold mb-1"><i class="fas fa-trophy mr-1"></i> Nuovi record</p>${prs.map(p => `<p class="text-sm text-white">${escapeHtml(p)}</p>`).join('')}</div>` : ''}
            <p class="text-sm text-gray-300"><i class="fas fa-calendar-check text-gym-gold mr-1"></i> Questa settimana: <b class="text-white">${week.thisWeek}/${week.goal}</b> allenamenti${week.streak > 1 ? ` · <b class="text-white">${week.streak}</b> settimane di fila` : ''}</p>
            <p class="text-xs text-gray-500 mt-3">Le serie sono state azzerate per la prossima volta: pesi e record restano nello storico.</p>
            <button type="button" class="sheet-close mt-5 w-full px-6 py-3 bg-gym-gold text-black rounded-full font-bold">Chiudi</button>
            <button type="button" class="invite-open mt-2 w-full px-6 py-3 rounded-full border border-gray-700 text-gray-300 text-sm font-bold"><i class="fas fa-user-plus mr-1"></i> Ti alleni con qualcuno? Invitalo su GymApp</button>`);
        sheetBody.querySelector('.sheet-close').onclick = closeSheet;
    }

    // --- STATISTICHE SETTIMANALI ---
    function mondayOf(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
    function weekStats() {
        const sessions = loadJSON(SESS_KEY, []) || [];
        const plan = loadJSON(PLAN_KEY, null);
        const goal = parseInt(localStorage.getItem(GOAL_KEY), 10) || (plan && plan.profile && plan.profile.days) || 3;
        const weeks = new Set(sessions.map(s => dayStr(mondayOf(new Date(s.d + 'T12:00:00')))));
        const thisMonday = mondayOf(new Date());
        const thisWeek = sessions.filter(s => new Date(s.d + 'T12:00:00') >= thisMonday).length;
        let streak = 0;
        const cursor = new Date(thisMonday);
        if (!weeks.has(dayStr(cursor))) cursor.setDate(cursor.getDate() - 7); // la settimana in corso non interrompe la serie
        while (weeks.has(dayStr(cursor))) { streak++; cursor.setDate(cursor.getDate() - 7); }
        return { sessions, goal, thisWeek, streak };
    }

    // --- PAGINA PROGRESSI ---
    let calMonth = new Date(); calMonth.setDate(1);
    function openProgress() {
        const { sessions, goal, thisWeek, streak } = weekStats();
        const now = new Date();
        const monthCount = sessions.filter(s => s.d.startsWith(`${now.getFullYear()}-${pad2(now.getMonth() + 1)}`)).length;
        const bw = (loadJSON(BODY_KEY, []) || []).sort((a, b) => (a.d < b.d ? -1 : 1));
        const records = Object.entries(workoutLog).map(([k, list]) => {
            const best = list.reduce((m, e) => (e.w > (m ? m.w : 0) ? e : m), null);
            return best ? { k, w: best.w, d: best.d, name: (best.n || k) } : null;
        }).filter(Boolean).sort((a, b) => b.w - a.w).slice(0, 10);
        const nameFor = k => {
            for (const s of sectionsData) for (const d of s.days) for (const ex of d.exercises) if (exKey(ex) === k) return ex.name;
            return k.charAt(0).toUpperCase() + k.slice(1);
        };
        const goalPct = Math.min(100, Math.round((thisWeek / goal) * 100));
        const body = openSheet('I tuoi progressi', `
            <div class="grid grid-cols-3 gap-2 mb-4">
                <div class="bg-gym-dark rounded-xl p-3 border border-gray-800 text-center"><p class="text-2xl font-bold text-white">${monthCount}</p><p class="text-xs text-gray-500">questo mese</p></div>
                <div class="bg-gym-dark rounded-xl p-3 border border-gray-800 text-center"><p class="text-2xl font-bold text-white">${streak}</p><p class="text-xs text-gray-500">settimane di fila</p></div>
                <div class="bg-gym-dark rounded-xl p-3 border border-gray-800 text-center"><p class="text-2xl font-bold text-white">${sessions.length}</p><p class="text-xs text-gray-500">in totale</p></div>
            </div>
            <div class="bg-gym-dark rounded-xl p-4 border border-gray-800 mb-4">
                <div class="flex justify-between items-center mb-2">
                    <p class="text-sm text-gray-300">Obiettivo settimanale: <b class="text-white">${thisWeek}/${goal}</b></p>
                    <span class="flex items-center gap-1">
                        <button type="button" class="goal-minus w-8 h-8 rounded-full border border-gray-700 text-gray-300" aria-label="Diminuisci obiettivo">−</button>
                        <button type="button" class="goal-plus w-8 h-8 rounded-full border border-gray-700 text-gray-300" aria-label="Aumenta obiettivo">+</button>
                    </span>
                </div>
                <div class="h-2 rounded-full bg-gray-800 overflow-hidden"><div class="h-full bg-gym-gold rounded-full" style="width:${goalPct}%"></div></div>
            </div>
            <div class="bg-gym-dark rounded-xl p-4 border border-gray-800 mb-4 cal-slot"></div>
            <div class="bg-gym-dark rounded-xl p-4 border border-gray-800 mb-4">
                <p class="text-sm font-bold text-white mb-2"><i class="fas fa-weight-scale text-gym-gold mr-1"></i> Peso corporeo</p>
                <div class="flex gap-2 mb-3">
                    <input type="text" inputmode="decimal" class="bw-input flex-1 min-w-0 bg-gym-card border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:border-gym-gold focus:outline-none" placeholder="Il tuo peso oggi (kg)" value="${bw.length ? String(bw[bw.length - 1].w).replace('.', ',') : ''}">
                    <button type="button" class="bw-save px-4 py-2 rounded-lg bg-gym-gold text-black text-sm font-bold">Salva</button>
                </div>
                <div class="bw-chart"></div>
            </div>
            ${measuresCardHtml()}
            <div class="ph-slot"></div>
            <div class="bg-gym-dark rounded-xl p-4 border border-gray-800 mb-4">
                <p class="text-sm font-bold text-white mb-2"><i class="fas fa-trophy text-gym-gold mr-1"></i> Record personali</p>
                ${records.length ? `<ul class="space-y-1">${records.map(r => `<li class="flex justify-between gap-3 text-sm"><span class="text-gray-300 truncate">${escapeHtml(nameFor(r.k))}</span><span class="text-white font-bold whitespace-nowrap">${escapeHtml(fmtKg(r.w))} <span class="text-gray-500 font-normal text-xs">${escapeHtml(fmtDay(r.d))}</span></span></li>`).join('')}</ul>` : '<p class="text-xs text-gray-500">Scrivi i pesi durante l\'allenamento: qui compariranno i tuoi massimi.</p>'}
            </div>
            <div class="bg-gym-dark rounded-xl p-4 border border-gray-800 mb-4">
                <p class="text-sm font-bold text-white mb-2"><i class="fas fa-clock-rotate-left text-gym-gold mr-1"></i> Ultimi allenamenti</p>
                ${sessions.length ? `<ul class="space-y-2">${sessions.slice().sort((a, b) => b.end - a.end).slice(0, 8).map(s => `<li class="text-sm flex justify-between gap-3"><span class="min-w-0"><span class="text-gray-500">${escapeHtml(fmtDay(s.d))}</span> <span class="text-gray-200">${escapeHtml(s.title)}</span></span><span class="text-gray-400 whitespace-nowrap">${s.minutes}' · ${s.sets} serie</span></li>`).join('')}</ul>` : '<p class="text-xs text-gray-500">A fine allenamento tocca "Termina allenamento": qui trovi lo storico.</p>'}
            </div>
            <div class="bg-gym-dark rounded-xl p-4 border border-gray-800">
                <p class="text-sm font-bold text-white mb-1"><i class="fas fa-shield-halved text-gym-gold mr-1"></i> Backup dei dati</p>
                <p class="text-xs text-gray-500 mb-3">I dati stanno solo su questo telefono. Salva un backup (su Drive, WhatsApp o email) per non perderli se cambi telefono.</p>
                <label class="flex items-center gap-2 text-xs text-gray-300 mb-2"><input type="checkbox" class="bk-media accent-yellow-500"> Includi foto e video (esercizi e progressi: file più grande)</label>
                <input type="password" autocomplete="new-password" class="bk-pass w-full bg-gym-card border border-gray-700 rounded-lg px-3 py-2 text-white text-sm mb-1 focus:border-gym-gold focus:outline-none" placeholder="Password per proteggerlo (facoltativa)">
                <p class="text-[11px] text-gray-500 mb-3">Il backup contiene peso, allergie e allenamenti: con una password nessuno può leggerlo. Se la dimentichi non si può recuperare.</p>
                <div class="grid grid-cols-2 gap-2">
                    <button type="button" class="bk-export px-3 py-3 rounded-xl bg-gym-gold text-black text-sm font-bold"><i class="fas fa-download mr-1"></i> Salva backup</button>
                    <label class="px-3 py-3 rounded-xl border border-gym-gold text-gym-gold text-sm font-bold text-center cursor-pointer"><i class="fas fa-upload mr-1"></i> Ripristina<input type="file" accept=".json,application/json" class="bk-import hidden"></label>
                </div>
                <button type="button" class="invite-open mt-3 w-full px-3 py-3 rounded-xl border border-gym-gold text-gym-gold text-sm font-bold"><i class="fas fa-user-plus mr-1"></i> Invita un amico</button>
                <button type="button" class="guide-open mt-3 w-full text-xs text-gray-500 underline">Rivedi la guida dell'app</button>
                <button type="button" class="privacy-open mt-2 w-full text-xs text-gray-500 underline">Privacy e cancellazione dei dati</button>
            </div>`);

        const setGoal = d => { localStorage.setItem(GOAL_KEY, String(Math.min(7, Math.max(1, goal + d)))); openProgress(); };
        body.querySelector('.goal-minus').onclick = () => setGoal(-1);
        body.querySelector('.goal-plus').onclick = () => setGoal(1);
        renderCalendar(body.querySelector('.cal-slot'), sessions);
        wireMeasures(body);
        const phSlot = body.querySelector('.ph-slot');
        photosCardHtml().then(html => { if (phSlot.isConnected) { phSlot.innerHTML = html; wirePhotos(phSlot); } });
        body.querySelector('.bw-chart').appendChild(lineChart(bw.slice(-20).map(e => ({ label: fmtDay(e.d), y: e.w })), 'kg', 'Il grafico compare dalla seconda pesata: pesati una volta a settimana, sempre alla stessa ora.'));
        body.querySelector('.bw-save').onclick = () => {
            const w = num(body.querySelector('.bw-input').value);
            if (w < 30 || w > 300) { showToast('Scrivi un peso valido in kg'); return; }
            const list = (loadJSON(BODY_KEY, []) || []).filter(e => e.d !== dayStr());
            list.push({ d: dayStr(), w });
            saveJSON(BODY_KEY, list);
            showToast('Peso salvato');
            openProgress();
        };
        body.querySelector('.bk-export').onclick = () => {
            const pwd = body.querySelector('.bk-pass').value;
            if (pwd && pwd.length < 6) { showToast('La password deve avere almeno 6 caratteri'); return; }
            exportBackup(body.querySelector('.bk-media').checked, pwd);
        };
        body.querySelector('.bk-import').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) importBackup(f); });
        body.querySelector('.guide-open').onclick = () => openGuide(0);
    }

    function renderCalendar(slot, sessions) {
        const y = calMonth.getFullYear(), m = calMonth.getMonth();
        const done = new Set(sessions.map(s => s.d));
        const first = (new Date(y, m, 1).getDay() + 6) % 7;
        const days = new Date(y, m + 1, 0).getDate();
        const today = dayStr();
        let cells = '';
        for (let i = 0; i < first; i++) cells += '<span></span>';
        for (let d = 1; d <= days; d++) {
            const ds = `${y}-${pad2(m + 1)}-${pad2(d)}`;
            const on = done.has(ds);
            cells += `<span class="h-9 flex items-center justify-center rounded-full text-sm ${on ? 'bg-gym-gold text-black font-bold' : (ds === today ? 'border border-gym-gold text-white' : 'text-gray-400')}" ${on ? 'aria-label="Allenamento fatto"' : ''}>${d}</span>`;
        }
        slot.innerHTML = `
            <div class="flex justify-between items-center mb-3">
                <button type="button" class="cal-prev w-8 h-8 rounded-full text-gray-400 hover:text-gym-gold" aria-label="Mese precedente"><i class="fas fa-chevron-left"></i></button>
                <p class="text-sm font-bold text-white capitalize">${MONTHS[m]} ${y}</p>
                <button type="button" class="cal-next w-8 h-8 rounded-full text-gray-400 hover:text-gym-gold" aria-label="Mese successivo"><i class="fas fa-chevron-right"></i></button>
            </div>
            <div class="grid grid-cols-7 gap-1 text-center text-[11px] text-gray-500 mb-1">${['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(d => `<span>${d}</span>`).join('')}</div>
            <div class="grid grid-cols-7 gap-1">${cells}</div>`;
        slot.querySelector('.cal-prev').onclick = () => { calMonth.setMonth(calMonth.getMonth() - 1); renderCalendar(slot, sessions); };
        slot.querySelector('.cal-next').onclick = () => { calMonth.setMonth(calMonth.getMonth() + 1); renderCalendar(slot, sessions); };
    }

    // --- BACKUP ---
    const blobToDataUrl = blob => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsDataURL(blob); });
    // Cifratura facoltativa del backup: AES-GCM con chiave derivata dalla password (PBKDF2, 250.000 iterazioni)
    const b64 = buf => { let s = ''; new Uint8Array(buf).forEach(b => { s += String.fromCharCode(b); }); return btoa(s); };
    const unb64 = str => Uint8Array.from(atob(str), c => c.charCodeAt(0));
    async function deriveKey(password, salt) {
        const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
        return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    }
    async function encryptText(text, password) {
        const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
        const key = await deriveKey(password, salt);
        const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
        return { app: 'GymApp', format: 2, encrypted: true, salt: b64(salt), iv: b64(iv), data: b64(data) };
    }
    async function decryptText(obj, password) {
        const key = await deriveKey(password, unb64(obj.salt));
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(obj.iv) }, key, unb64(obj.data));
        return new TextDecoder().decode(plain);
    }

    async function exportBackup(includeMedia, password) {
        try {
            const data = { app: 'GymApp', format: 1, version: APP_VERSION, exportedAt: new Date().toISOString(), storage: {}, media: [] };
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.startsWith('gym_')) data.storage[k] = localStorage.getItem(k);
            }
            if (includeMedia) {
                data.photos = [];
                try { for (const p of await MediaStore.photos()) data.photos.push({ key: p.key, d: p.value.d, data: await blobToDataUrl(p.value.blob) }); } catch (e) { /* nessuna foto */ }
            }
            for (const [key, rec] of customMedia) {
                if (rec.kind === 'youtube') data.media.push({ key, kind: 'youtube', ytId: rec.ytId });
                else if (includeMedia && rec.blob) data.media.push({ key, kind: 'file', mime: rec.mime, name: rec.name, data: await blobToDataUrl(rec.blob) });
            }
            const name = `GymApp-backup-${dayStr()}.json`;
            const payload = password ? JSON.stringify(await encryptText(JSON.stringify(data), password)) : JSON.stringify(data);
            const file = new File([payload], name, { type: 'application/json' });
            if (navigator.canShare && navigator.canShare({ files: [file] })) {
                try { await navigator.share({ files: [file], title: 'Backup GymApp' }); showToast('Backup pronto'); return; }
                catch (e) { if (e && e.name === 'AbortError') return; }
            }
            const url = URL.createObjectURL(file);
            const a = document.createElement('a');
            a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            showToast('Backup scaricato');
        } catch (e) {
            console.error(e);
            showToast('Non riesco a creare il backup');
        }
    }
    const MAX_BACKUP_BYTES = 400 * 1024 * 1024;
    async function importBackup(file) {
        try {
            if (file.size > MAX_BACKUP_BYTES) throw new Error('Il file è troppo grande per essere un backup di GymApp.');
            let data = JSON.parse(await file.text());
            if (data && data.encrypted) {
                const pwd = prompt('Questo backup è protetto. Scrivi la password:');
                if (!pwd) return;
                try { data = JSON.parse(await decryptText(data, pwd)); }
                catch (e) { throw new Error('Password sbagliata o file danneggiato.'); }
            }
            if (!data || !['GymApp', 'GymAI'].includes(data.app) /* accetta anche i backup col vecchio nome */ || typeof data.storage !== 'object' || Array.isArray(data.storage)) throw new Error('Questo file non è un backup di GymApp.');
            const when = new Date(data.exportedAt);
            if (!confirm(`Ripristino il backup${isNaN(when) ? '' : ' del ' + when.toLocaleDateString('it-IT')}? I dati attuali su questo telefono verranno sostituiti.`)) return;
            // Solo le chiavi di GymApp, solo testo JSON valido, ripulito
            const entries = Object.entries(data.storage).filter(([k, v]) => /^gym_[a-z_]{1,40}$/.test(k) && typeof v === 'string' && v.length < 20 * 1024 * 1024);
            const clean = [];
            for (const [k, v] of entries) {
                try { clean.push([k, JSON.stringify(sanitizeData(JSON.parse(v)))]); } catch (e) { /* valore non valido: ignorato */ }
            }
            Object.keys(localStorage).filter(k => k.startsWith('gym_')).forEach(k => localStorage.removeItem(k));
            clean.forEach(([k, v]) => localStorage.setItem(k, v));
            for (const m of Array.isArray(data.media) ? data.media : []) {
                if (!m || typeof m.key !== 'string') continue;
                const key = m.key.replace(/[<>]/g, '').slice(0, 200);
                if (m.kind === 'youtube' && /^[\w-]{11}$/.test(m.ytId || '')) {
                    await MediaStore.put(key, { kind: 'youtube', ytId: m.ytId, savedAt: Date.now() });
                } else if (m.kind === 'file' && typeof m.data === 'string' && /^data:(image|video)\/[\w.+-]+;base64,/.test(m.data)) {
                    // solo file contenuti nel backup: nessun indirizzo esterno viene aperto
                    const blob = await (await fetch(m.data)).blob();
                    if (!/^(image|video)\//.test(blob.type)) continue;
                    await MediaStore.put(key, { kind: 'file', blob, mime: blob.type, name: String(m.name || '').replace(/[<>]/g, '').slice(0, 200), savedAt: Date.now() });
                }
            }
            for (const ph of Array.isArray(data.photos) ? data.photos : []) {
                if (!ph || typeof ph.key !== 'string' || !/^p\d{1,16}$/.test(ph.key) || !/^\d{4}-\d{2}-\d{2}$/.test(ph.d || '')) continue;
                if (typeof ph.data !== 'string' || !/^data:image\/[\w.+-]+;base64,/.test(ph.data)) continue;
                const blob = await (await fetch(ph.data)).blob();
                if (/^image\//.test(blob.type)) await MediaStore.putPhoto(ph.key, { d: ph.d, blob });
            }
            localStorage.setItem(ONBOARD_KEY, '1');
            location.reload();
        } catch (e) {
            console.error(e);
            alert(e.message || 'Backup non valido.');
        }
    }

    // --- GENERATORE DI SCHEDA ---
    function chipGroup(name, options, value) {
        return `<div class="flex flex-wrap gap-2" data-group="${name}">${options.map(([v, label, hint]) =>
            `<button type="button" data-value="${v}" class="chip px-4 py-2 rounded-xl border text-sm font-bold transition text-left ${String(v) === String(value) ? 'bg-gym-gold text-black border-gym-gold' : 'border-gray-700 text-gray-300 hover:border-gym-gold'}">${label}${hint ? `<span class="block text-[11px] font-normal opacity-70">${hint}</span>` : ''}</button>`).join('')}</div>`;
    }
    function openGenerator(prefill) {
        const plan = loadJSON(PLAN_KEY, null);
        const p = Object.assign({ days: 3, goal: 'tonificare', body: 'normale', level: 0, age: '', weight: '', height: '', sex: '' }, (plan && plan.profile) || {}, prefill || {});
        const field = (label, inner) => `<div class="mb-5"><p class="text-sm font-bold text-white mb-2">${label}</p>${inner}</div>`;
        const input = (cls, ph, val, mode) => `<input type="text" inputmode="${mode}" class="${cls} w-full bg-gym-dark border border-gray-700 rounded-xl px-3 py-3 text-white focus:border-gym-gold focus:outline-none" placeholder="${ph}" value="${escapeHtml(val || '')}">`;
        const body = openSheet('Crea la tua scheda', `
            <p class="text-sm text-gray-400 mb-5">Rispondi a poche domande: preparo una scheda di 4 settimane con esercizi, serie, ripetizioni e recuperi.</p>
            ${field('Dove ti alleni?', chipGroup('place', [['palestra', 'In palestra'], ['corpo_libero', 'Corpo libero', 'a casa o al parco, senza attrezzi'], ['casa_manubri', 'A casa con manubri']], p.place || 'palestra'))}
            ${field('Quanti giorni a settimana ti alleni?', chipGroup('days', [[2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6']], p.days))}
            ${field('Il tuo obiettivo', chipGroup('goal', [['massa', 'Massa muscolare'], ['dimagrire', 'Dimagrire'], ['tonificare', 'Tonificare'], ['forza', 'Forza']], p.goal))}
            ${field('La tua corporatura', chipGroup('body', [['magro', 'Magro', 'fatico a prendere peso'], ['normale', 'Normale'], ['robusto', 'Robusto', 'prendo peso facilmente']], p.body))}
            ${field('Da quanto ti alleni?', chipGroup('level', [[0, 'Principiante', 'meno di 6 mesi'], [1, 'Intermedio', '6 mesi – 2 anni'], [2, 'Avanzato', 'più di 2 anni']], p.level))}
            <div class="grid grid-cols-2 gap-3 mb-5">
                <div><p class="text-sm font-bold text-white mb-2">Età</p>${input('g-age', 'anni', p.age, 'numeric')}</div>
                <div><p class="text-sm font-bold text-white mb-2">Peso</p>${input('g-weight', 'kg', p.weight ? String(p.weight).replace('.', ',') : '', 'decimal')}</div>
                <div><p class="text-sm font-bold text-white mb-2">Altezza <span class="font-normal text-gray-500">(facolt.)</span></p>${input('g-height', 'cm', p.height || '', 'numeric')}</div>
                <div><p class="text-sm font-bold text-white mb-2">Sesso <span class="font-normal text-gray-500">(facolt.)</span></p>${chipGroup('sex', [['M', 'Uomo'], ['F', 'Donna']], p.sex)}</div>
            </div>
            ${field('Vuoi anche il menù della settimana?', chipGroup('menu', [['no', 'No, grazie'], ['auto', 'Sì, in automatico'], ['frigo', 'Sì, con quello che ho in casa']], getMenu() ? 'no' : 'auto'))}
            <p class="g-error text-sm text-red-400 mb-3 hidden"></p>
            <button type="button" class="g-submit w-full px-6 py-4 rounded-full bg-gym-gold text-black font-bold shadow-gold"><i class="fas fa-wand-magic-sparkles mr-2"></i>Crea la mia scheda</button>
            <p class="text-[11px] text-gray-500 mt-3 text-center">Indicazioni generali, non mediche. Se hai problemi di salute o non ti alleni da tempo, senti prima il medico.</p>`);
        const state = { days: p.days, goal: p.goal, body: p.body, level: p.level, sex: p.sex, place: p.place || 'palestra', menu: getMenu() ? 'no' : 'auto' };
        body.querySelectorAll('[data-group="sex"]').forEach(g => { g.dataset.optional = '1'; }); // il sesso si può deselezionare
        wireChips(body, state);
        body.querySelector('.g-submit').onclick = () => {
            const err = body.querySelector('.g-error');
            const age = parseInt(body.querySelector('.g-age').value, 10);
            const weight = num(body.querySelector('.g-weight').value);
            const height = num(body.querySelector('.g-height').value);
            const fail = msg => { err.textContent = msg; err.classList.remove('hidden'); };
            if (!(age >= 14 && age <= 90)) return fail('Scrivi un\'età tra 14 e 90 anni.');
            if (!(weight >= 35 && weight <= 250)) return fail('Scrivi il peso in kg (tra 35 e 250).');
            if (height && !(height >= 120 && height <= 230)) return fail('L\'altezza va in centimetri (es. 175).');
            if (sectionsData.length && !(plan) && !confirm('Sostituisco la scheda attuale con quella nuova? Pesi, record e allenamenti fatti restano salvati.')) return;
            const result = self.GymGenerator.generatePlan(Object.assign({}, state, { age, weight, height, cycle: prefill && prefill.cycle }));
            saveJSON(PLAN_KEY, { profile: result.profile, advice: result.advice, createdAt: Date.now() });
            if (weight) {
                const list = (loadJSON(BODY_KEY, []) || []).filter(e => e.d !== dayStr());
                list.push({ d: dayStr(), w: weight });
                saveJSON(BODY_KEY, list);
            }
            setsProgress = {};
            saveProgress();
            saveSectionsToStorage(result.sections);
            loadSavedBtn.classList.remove('hidden');
            closeSheet();
            renderSections(result.sections, 0, 0);
            if (state.menu && state.menu !== 'no') openFoodSetup({ mode: state.menu }, true);
            else openAdvice(true);
        };
    }

    function openAdvice(justCreated) {
        const plan = loadJSON(PLAN_KEY, null);
        if (!plan) return;
        const a = plan.advice;
        openSheet(justCreated ? 'La tua scheda è pronta 💪' : 'Il tuo piano', `
            <p class="text-sm text-gym-goldLight mb-4">${escapeHtml(a.summary)}</p>
            <p class="text-sm text-gray-300 mb-4">4 settimane: <b class="text-white">adattamento</b>, <b class="text-white">costruzione</b>, <b class="text-white">intensificazione</b> e ${plan.profile.level === 0 ? '<b class="text-white">consolidamento</b>' : '<b class="text-white">scarico</b>'}. Le trovi nel menu <i class="fas fa-bars text-gym-gold"></i>; ogni settimana l'app apre quella giusta.</p>
            ${a.facts.length ? `<div class="grid grid-cols-1 gap-2 mb-4">${a.facts.map(f => `<div class="bg-gym-dark rounded-xl p-3 border border-gray-800 flex justify-between gap-3 items-center"><div><p class="text-sm text-gray-300">${escapeHtml(f.label)}</p><p class="text-[11px] text-gray-500">${escapeHtml(f.hint)}</p></div><p class="text-lg font-bold text-white whitespace-nowrap">${escapeHtml(f.value)}</p></div>`).join('')}</div>` : ''}
            <ul class="space-y-2 mb-4">${a.tips.map(t => `<li class="text-sm text-gray-300 flex gap-2"><i class="fas fa-check text-gym-gold mt-1"></i><span>${escapeHtml(t)}</span></li>`).join('')}</ul>
            <p class="text-[11px] text-gray-500">${escapeHtml(a.disclaimer)}</p>
            ${getMenu() ? '' : '<button type="button" class="adv-food mt-5 w-full px-6 py-3 border border-gym-gold text-gym-gold rounded-full font-bold"><i class="fas fa-utensils mr-2"></i>Crea anche il menù della settimana</button>'}
            <button type="button" class="sheet-close mt-3 w-full px-6 py-3 bg-gym-gold text-black rounded-full font-bold">${justCreated ? 'Inizia' : 'Chiudi'}</button>`);
        sheetBody.querySelector('.sheet-close').onclick = closeSheet;
        const af = sheetBody.querySelector('.adv-food');
        if (af) af.onclick = () => openFoodSetup();
    }

    // Banner del piano generato (sopra i giorni)
    const planBanner = $('planBanner');
    function planWeekIndex(plan) { return Math.floor((Date.now() - plan.createdAt) / (7 * 86400000)); }
    function renderPlanBanner() {
        const plan = loadJSON(PLAN_KEY, null);
        if (!plan || !sectionsData.length) { planBanner.classList.add('hidden'); return; }
        const w = planWeekIndex(plan);
        const finished = w >= 4;
        planBanner.classList.remove('hidden');
        planBanner.innerHTML = `
            <div class="flex items-center gap-3 bg-gym-card border ${finished ? 'border-gym-gold' : 'border-gray-800'} rounded-2xl px-4 py-3 mb-4">
                <i class="fas ${finished ? 'fa-flag-checkered' : 'fa-wand-magic-sparkles'} text-gym-gold"></i>
                <div class="flex-1 min-w-0">
                    <p class="text-sm font-bold text-white truncate">${finished ? 'Mese completato!' : `Il tuo piano · settimana ${Math.min(w, 3) + 1} di 4`}</p>
                    <p class="text-xs text-gray-500 truncate">${escapeHtml(plan.advice.summary)}</p>
                </div>
                ${finished
                    ? '<button type="button" class="pb-next px-3 py-2 rounded-full bg-gym-gold text-black text-xs font-bold whitespace-nowrap">Mese nuovo</button>'
                    : '<button type="button" class="pb-food px-3 py-2 rounded-full border border-gray-700 text-gray-300 text-xs font-bold whitespace-nowrap hover:border-gym-gold" aria-label="Menù della settimana"><i class="fas fa-utensils"></i></button><button type="button" class="pb-advice px-3 py-2 rounded-full border border-gray-700 text-gray-300 text-xs font-bold whitespace-nowrap hover:border-gym-gold">Consigli</button>'}
            </div>`;
        const pf = planBanner.querySelector('.pb-food');
        if (pf) pf.onclick = () => openFood();
        const adv = planBanner.querySelector('.pb-advice');
        if (adv) adv.onclick = () => openAdvice(false);
        const next = planBanner.querySelector('.pb-next');
        if (next) next.onclick = () => openGenerator({ cycle: (plan.profile.cycle || 0) + 1 });
    }

    // --- ALIMENTAZIONE: MENÙ DELLA SETTIMANA ---
    const FOOD_PREFS_KEY = 'gym_food_prefs', MENU_KEY = 'gym_menu', FOOD_PROFILE_KEY = 'gym_food_profile', SHOP_KEY = 'gym_shop_checked';
    const Menu = self.GymMenu;

    function multiChips(name, options, values) {
        const set = new Set(values || []);
        return `<div class="flex flex-wrap gap-2" data-multi="${name}">${options.map(([v, label]) =>
            `<button type="button" data-value="${escapeHtml(v)}" aria-pressed="${set.has(v)}" class="chip px-3 py-2 rounded-xl border text-sm font-bold transition ${set.has(v) ? 'bg-gym-gold text-black border-gym-gold' : 'border-gray-700 text-gray-300 hover:border-gym-gold'}">${escapeHtml(label)}</button>`).join('')}</div>`;
    }
    function wireChips(root, state) {
        root.querySelectorAll('[data-group]').forEach(group => {
            group.addEventListener('click', e => {
                const chip = e.target.closest('.chip');
                if (!chip) return;
                const name = group.dataset.group;
                const same = String(state[name]) === chip.dataset.value;
                state[name] = group.dataset.optional && same ? '' : chip.dataset.value;
                group.querySelectorAll('.chip').forEach(c => setChip(c, String(state[name]) === c.dataset.value));
                group.dispatchEvent(new CustomEvent('chipchange', { bubbles: true, detail: { name } }));
            });
        });
        root.querySelectorAll('[data-multi]').forEach(group => {
            const name = group.dataset.multi;
            state[name] = new Set(state[name] || []);
            group.addEventListener('click', e => {
                const chip = e.target.closest('.chip');
                if (!chip) return;
                const v = chip.dataset.value;
                if (state[name].has(v)) state[name].delete(v); else state[name].add(v);
                setChip(chip, state[name].has(v));
                group.dispatchEvent(new CustomEvent('chipchange', { bubbles: true, detail: { name } }));
            });
        });
    }
    function setChip(c, on) {
        c.setAttribute('aria-pressed', String(on));
        c.classList.toggle('bg-gym-gold', on); c.classList.toggle('text-black', on); c.classList.toggle('border-gym-gold', on);
        c.classList.toggle('border-gray-700', !on); c.classList.toggle('text-gray-300', !on);
    }

    // Un menù salvato è valido solo se ha 7 giorni con i pasti: altrimenti è come se non ci fosse
    function getMenu() {
        const m = loadJSON('gym_menu', null);
        if (!m || typeof m !== 'object' || !Array.isArray(m.days) || m.days.length !== 7 || !m.prefs || !m.targets) return null;
        if (!m.days.every(d => d && Array.isArray(d.meals) && d.meals.every(x => x && typeof x.rid === 'string' && typeof x.type === 'string'))) return null;
        m.prefs.allergies = Array.isArray(m.prefs.allergies) ? m.prefs.allergies : [];
        m.prefs.pantry = Array.isArray(m.prefs.pantry) ? m.prefs.pantry : [];
        ['kcal', 'protein'].forEach(k => { if (typeof m.targets[k] !== 'number') m.targets[k] = null; });
        if (m.foodTargets) ['kcal', 'protein'].forEach(k => { if (typeof m.foodTargets[k] !== 'number') m.foodTargets[k] = m.targets[k]; });
        return m;
    }

    function foodProfile() {
        const plan = loadJSON(PLAN_KEY, null);
        return plan ? plan.profile : loadJSON(FOOD_PROFILE_KEY, null);
    }

    function openFoodSetup(prefill, fromPlan) {
        const saved = loadJSON(FOOD_PREFS_KEY, null) || {};
        const prefs = Object.assign({ diet: 'onnivoro', allergies: [], avoid: '', meals: 4, mode: 'auto', pantry: [] }, saved, prefill || {});
        const plan = loadJSON(PLAN_KEY, null);
        const fp = loadJSON(FOOD_PROFILE_KEY, null) || {};
        const field = (label, inner, hint) => `<div class="mb-5"><p class="text-sm font-bold text-white mb-1">${label}</p>${hint ? `<p class="text-xs text-gray-500 mb-2">${hint}</p>` : '<div class="mb-2"></div>'}${inner}</div>`;
        const groups = {};
        Object.entries(Menu.INGREDIENTS).forEach(([id, x]) => {
            if (Menu.isStaple(id)) return;
            (groups[x[1]] = groups[x[1]] || []).push([id, x[0]]);
        });
        const pantryHtml = Object.keys(Menu.CATEGORIES).filter(c => groups[c]).map(c =>
            `<div class="pantry-cat mb-3"><p class="text-xs text-gym-goldLight mb-2">${escapeHtml(Menu.CATEGORIES[c])}</p>${multiChips('pantry', groups[c].sort((a, b) => a[1].localeCompare(b[1], 'it')), prefs.pantry)}</div>`).join('');
        const profileHtml = plan
            ? `<p class="text-sm text-gray-300 bg-gym-dark border border-gray-800 rounded-xl p-3"><i class="fas fa-link text-gym-gold mr-1"></i> Porzioni calcolate dalla tua scheda: ${escapeHtml(String(plan.profile.weight).replace('.', ','))} kg · ${escapeHtml(self.GymGenerator.GOALS[plan.profile.goal].label.toLowerCase())}${plan.profile.height && plan.profile.sex ? '' : ' <span class="text-gray-500">(aggiungi altezza e sesso nella scheda per calorie su misura)</span>'}</p>`
            : `<div class="grid grid-cols-3 gap-2 mb-3">
                    <input type="text" inputmode="numeric" class="fp-age bg-gym-dark border border-gray-700 rounded-xl px-3 py-3 text-white text-sm focus:border-gym-gold focus:outline-none" placeholder="Età" value="${escapeHtml(fp.age || '')}">
                    <input type="text" inputmode="decimal" class="fp-weight bg-gym-dark border border-gray-700 rounded-xl px-3 py-3 text-white text-sm focus:border-gym-gold focus:outline-none" placeholder="Peso kg" value="${escapeHtml(fp.weight || '')}">
                    <input type="text" inputmode="numeric" class="fp-height bg-gym-dark border border-gray-700 rounded-xl px-3 py-3 text-white text-sm focus:border-gym-gold focus:outline-none" placeholder="Altezza cm" value="${escapeHtml(fp.height || '')}">
               </div>
               <div class="mb-3">${chipGroup('fsex', [['M', 'Uomo'], ['F', 'Donna']], fp.sex || '')}</div>
               ${chipGroup('fgoal', [['massa', 'Massa'], ['dimagrire', 'Dimagrire'], ['tonificare', 'Tonificare'], ['forza', 'Forza']], fp.goal || 'tonificare')}`;

        const body = openSheet(fromPlan ? 'Ultimo passo: il menù' : 'Il tuo menù della settimana', `
            <p class="text-sm text-gray-400 mb-5">Preparo colazioni, pranzi, cene e spuntini per 7 giorni, con le porzioni adatte ai tuoi obiettivi e la lista della spesa.</p>
            ${field('Come lo preparo?', chipGroup('mode', [['auto', 'In automatico', 'scelgo io piatti vari'], ['frigo', 'Con quello che ho in casa', 'scegli cosa hai in frigo e in dispensa']], prefs.mode))}
            <div class="pantry-box ${prefs.mode === 'frigo' ? '' : 'hidden'} mb-5 bg-gym-dark border border-gray-800 rounded-xl p-3">
                <div class="flex items-center justify-between gap-2 mb-3">
                    <p class="text-sm font-bold text-white">Cosa hai in casa? <span class="pantry-count text-gym-gold"></span></p>
                </div>
                <input type="search" class="pantry-search w-full bg-gym-card border border-gray-700 rounded-xl px-3 py-2 text-white text-sm mb-3 focus:border-gym-gold focus:outline-none" placeholder="Cerca un alimento...">
                ${pantryHtml}
                <p class="text-[11px] text-gray-500">Olio, sale, spezie e aglio li considero sempre in casa.</p>
            </div>
            ${field('Come mangi?', chipGroup('diet', Object.entries(Menu.DIETS), prefs.diet))}
            ${field('Allergie e intolleranze', multiChips('allergies', Object.entries(Menu.ALLERGENS).map(([k, v]) => [k, v[0]]), prefs.allergies), 'Tocca tutte quelle che ti riguardano. Escludo gli alimenti che le contengono e, dove posso, li sostituisco.')}
            ${field('Altro da evitare', `<input type="text" class="f-avoid w-full bg-gym-dark border border-gray-700 rounded-xl px-3 py-3 text-white text-sm focus:border-gym-gold focus:outline-none" placeholder="es. funghi, tonno, peperoni" value="${escapeHtml(prefs.avoid || '')}">`, 'Alimenti che non ti piacciono, separati da virgola.')}
            ${field('Pasti al giorno', chipGroup('meals', [[3, '3', 'colazione, pranzo, cena'], [4, '4', '+ uno spuntino'], [5, '5', '+ due spuntini']], prefs.meals))}
            ${field('Dati per le porzioni', profileHtml)}
            <p class="f-error text-sm text-red-400 mb-3 hidden"></p>
            <button type="button" class="f-submit w-full px-6 py-4 rounded-full bg-gym-gold text-black font-bold shadow-gold"><i class="fas fa-utensils mr-2"></i>Crea il menù</button>
            <p class="text-[11px] text-gray-500 mt-3 text-center">Indicazioni generali, non mediche. Con allergie gravi, celiachia o patologie segui il medico o il nutrizionista e controlla sempre le etichette (anche le "tracce").</p>`);

        const state = { mode: prefs.mode, diet: prefs.diet, meals: String(prefs.meals), allergies: prefs.allergies, pantry: prefs.pantry, fsex: fp.sex || '', fgoal: fp.goal || 'tonificare' };
        body.querySelectorAll('[data-group="fsex"]').forEach(g => { g.dataset.optional = '1'; });
        wireChips(body, state);
        const pantryBox = body.querySelector('.pantry-box');
        const countEl = body.querySelector('.pantry-count');
        const updateCount = () => { countEl.textContent = state.pantry.size ? `(${state.pantry.size})` : ''; };
        updateCount();
        body.addEventListener('chipchange', e => {
            if (e.detail.name === 'mode') pantryBox.classList.toggle('hidden', state.mode !== 'frigo');
            if (e.detail.name === 'pantry') updateCount();
        });
        body.querySelector('.pantry-search').addEventListener('input', e => {
            const q = e.target.value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
            body.querySelectorAll('.pantry-box .chip').forEach(c => {
                const t = c.textContent.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                c.classList.toggle('hidden', !!q && !t.includes(q));
            });
            body.querySelectorAll('.pantry-cat').forEach(cat => cat.classList.toggle('hidden', !cat.querySelector('.chip:not(.hidden)')));
        });
        body.querySelector('.f-submit').onclick = () => {
            const err = body.querySelector('.f-error');
            const fail = m => { err.textContent = m; err.classList.remove('hidden'); err.scrollIntoView({ block: 'center' }); };
            if (state.mode === 'frigo' && state.pantry.size < 5) return fail('Seleziona almeno 5 alimenti che hai in casa, oppure scegli "In automatico".');
            let profile = plan ? plan.profile : null;
            if (!plan) {
                const age = parseInt(body.querySelector('.fp-age').value, 10);
                const weight = num(body.querySelector('.fp-weight').value);
                const height = num(body.querySelector('.fp-height').value);
                if (age && !(age >= 14 && age <= 90)) return fail('Scrivi un\'età tra 14 e 90 anni.');
                if (weight && !(weight >= 35 && weight <= 250)) return fail('Scrivi il peso in kg (tra 35 e 250).');
                if (height && !(height >= 120 && height <= 230)) return fail('L\'altezza va in centimetri (es. 175).');
                profile = { age, weight, height, sex: state.fsex, goal: state.fgoal, days: 3 };
                saveJSON(FOOD_PROFILE_KEY, profile);
            }
            const newPrefs = { diet: state.diet, allergies: [...state.allergies], avoid: body.querySelector('.f-avoid').value.trim(), meals: parseInt(state.meals, 10), mode: state.mode, pantry: [...state.pantry] };
            saveJSON(FOOD_PREFS_KEY, newPrefs);
            const menu = Menu.generateMenu(newPrefs, profile, Date.now() % 2147483647, loadSupps());
            if (menu.problems.length) return fail('Con queste restrizioni non trovo abbastanza piatti adatti. Prova a togliere qualche alimento da evitare.');
            saveJSON(MENU_KEY, menu);
            localStorage.removeItem(SHOP_KEY);
            openFood();
        };
    }

    let foodDay = null;
    function openFood(day) {
        const menu = getMenu();
        if (!menu) { openFoodSetup(); return; }
        if (!menu.foodTargets) { Menu.applySupplements(menu, loadSupps(), foodProfile() || {}); saveJSON(MENU_KEY, menu); }
        const supp = menu.supp || { kcal: 0, p: 0 };
        const supps = loadSupps();
        const todayIdx = (new Date().getDay() + 6) % 7;
        foodDay = day !== undefined ? day : (foodDay !== null ? foodDay : todayIdx);
        const t = menu.targets;
        const p = menu.prefs;
        const allergyNames = (p.allergies || []).map(a => Menu.ALLERGENS[a] ? Menu.ALLERGENS[a][0].split(' (')[0].toLowerCase() : a);
        const summary = [Menu.DIETS[p.diet], allergyNames.length ? 'senza ' + allergyNames.join(', ') : '', `${p.meals} pasti`, p.mode === 'frigo' ? 'da frigo e dispensa' : ''].filter(Boolean).join(' · ');
        const details = menu.days[foodDay].meals.map((m, i) => ({ m, i, d: Menu.mealDetail(menu, m) }));
        const dayK = details.reduce((s, x) => s + (x.d ? x.d.kcal : 0), 0);
        const dayP = details.reduce((s, x) => s + (x.d ? x.d.p : 0), 0);
        // media settimanale delle proteine, per il consiglio
        let weekP = 0, weekK = 0;
        menu.days.forEach(d => d.meals.forEach(m => { const x = Menu.mealDetail(menu, m); if (x) { weekP += x.p; weekK += x.kcal; } }));
        weekP = Math.round(weekP / 7 + supp.p);  // cibo + integratori
        weekK = Math.round(weekK / 7 + supp.kcal);
        const lowProtein = t.protein && weekP < t.protein * 0.85;
        // Cosa ridurre: se con gli integratori si supera di molto l'obiettivo
        const reduce = [];
        if (t.protein && supp.p > 0 && weekP > t.protein * 1.15) {
            const main = supps.filter(x => x.p > 0).sort((a, b) => b.p * b.servings - a.p * a.servings)[0];
            if (main) {
                const cut = Math.min(main.servings, Math.max(0.5, Math.round(((weekP - t.protein) / main.p) * 2) / 2));
                reduce.push(`Con menù e integratori arrivi a circa ${weekP} g di proteine al giorno, oltre l'obiettivo di ${t.protein} g: puoi togliere ${String(cut).replace('.', ',')} ${cut === 1 ? 'porzione' : 'porzioni'} di ${main.name}.`);
            }
        }
        // Integratori cambiati dopo aver creato il menù: i piatti vanno riscelti
        const gen = menu.genSupp || { kcal: 0, p: 0 };
        const stale = Math.abs(gen.p - supp.p) >= 15 || Math.abs(gen.kcal - supp.kcal) >= 150;
        if (t.kcal && supp.kcal > 0 && weekK > t.kcal * 1.1) reduce.push(`Le calorie totali (circa ${weekK.toLocaleString('it-IT')} al giorno) superano l'obiettivo: riduci gainer, barrette o frullati prima del cibo.`);
        const ageDays = Math.floor((Date.now() - menu.createdAt) / 86400000);

        const body = openSheet('Alimentazione', `
            <div class="bg-gym-dark border border-gray-800 rounded-xl p-3 mb-3">
                <p class="text-sm text-white font-bold">${t.kcal ? `Circa ${t.kcal.toLocaleString('it-IT')} kcal` : 'Porzioni standard'}${t.protein ? ` · ${t.protein} g di proteine` : ''} <span class="text-gray-500 font-normal">al giorno</span></p>
                <p class="text-xs text-gray-500 mt-1">${escapeHtml(summary)}</p>
                ${t.note ? `<p class="text-xs text-gym-goldLight mt-1">${escapeHtml(t.note)}</p>` : ''}
                ${supp.kcal || supp.p ? `<p class="text-xs text-gray-300 mt-2 pt-2 border-t border-gray-800"><i class="fas fa-capsules text-gym-gold mr-1"></i>Integratori: ${supp.kcal} kcal · ${supp.p} g → dal cibo ${menu.foodTargets && menu.foodTargets.kcal ? `circa ${menu.foodTargets.kcal.toLocaleString('it-IT')} kcal · ` : ''}${menu.foodTargets && menu.foodTargets.protein ? `${menu.foodTargets.protein} g` : ''}</p>` : ''}
            </div>
            ${stale ? `<div class="rounded-xl p-3 mb-3 border border-gym-gold bg-gym-gold bg-opacity-10"><p class="text-xs text-gym-goldLight mb-2"><i class="fas fa-capsules mr-1"></i>Hai cambiato gli integratori dopo aver creato il menù: ho già ridotto le porzioni, ma rifacendolo scelgo anche piatti adatti.</p><button type="button" class="f-restale w-full px-3 py-2 rounded-lg bg-gym-gold text-black text-xs font-bold"><i class="fas fa-shuffle mr-1"></i> Rifai il menù</button></div>` : ''}
            ${(stale ? [] : reduce).map(r => `<p class="text-xs rounded-xl p-3 mb-3 border border-amber-500 text-amber-300 bg-amber-500 bg-opacity-10"><i class="fas fa-scale-balanced mr-1"></i>${escapeHtml(r)}</p>`).join('')}
            ${ageDays >= 7 ? `<button type="button" class="f-new w-full mb-3 px-4 py-3 rounded-xl border border-gym-gold text-gym-gold text-sm font-bold"><i class="fas fa-calendar-plus mr-1"></i> È passata una settimana: crea il menù nuovo</button>` : ''}
            <div class="flex gap-2 overflow-x-auto hide-scrollbar pb-2 mb-3">${Menu.DAYS.map((d, i) =>
                `<button type="button" data-day="${i}" class="f-day whitespace-nowrap px-3 py-2 rounded-full text-xs font-bold border ${i === foodDay ? 'bg-gym-gold text-black border-gym-gold' : 'border-gray-700 text-gray-300'}">${d.slice(0, 3)}${i === todayIdx ? ' · oggi' : ''}</button>`).join('')}</div>
            <div class="space-y-3">${details.map(({ m, i, d }) => !d ? '' : `
                <div class="bg-gym-dark border border-gray-800 rounded-xl p-3">
                    <div class="flex justify-between items-start gap-2">
                        <div class="min-w-0">
                            <p class="text-[11px] uppercase tracking-wider text-gym-gold font-bold">${escapeHtml(m.label)}</p>
                            <p class="text-sm font-bold text-white leading-snug mt-0.5">${escapeHtml(d.n)}</p>
                            <p class="text-xs text-gray-400 mt-0.5">${d.kcal} kcal · ${d.p} g proteine</p>
                        </div>
                        <button type="button" data-swap="${i}" class="f-swap flex-shrink-0 px-2 py-1.5 rounded-lg border border-gray-700 text-gray-400 text-xs hover:text-gym-gold hover:border-gym-gold" aria-label="Cambia ${escapeHtml(m.label)}"><i class="fas fa-rotate"></i> Cambia</button>
                    </div>
                    <ul class="mt-2 space-y-0.5">${d.ing.map(([id, g]) => `<li class="text-xs text-gray-300">• ${escapeHtml(Menu.ingredientLine(id, g))}</li>`).join('')}</ul>
                    ${d.changes.length ? `<p class="text-[11px] text-gym-goldLight mt-2"><i class="fas fa-shield-halved mr-1"></i>${escapeHtml(d.changes.join(' · '))}</p>` : ''}
                    ${d.missing.length ? `<p class="text-[11px] text-amber-400 mt-1"><i class="fas fa-cart-shopping mr-1"></i>Da comprare: ${escapeHtml(d.missing.map(id => Menu.INGREDIENTS[id][0].toLowerCase()).join(', '))}</p>` : (p.mode === 'frigo' ? '<p class="text-[11px] text-green-400 mt-1"><i class="fas fa-check mr-1"></i>Hai già tutto</p>' : '')}
                </div>`).join('')}</div>
            <p class="text-xs text-gray-400 mt-3 text-right">Totale ${Menu.DAYS[foodDay].toLowerCase()}: <b class="text-white">${dayK.toLocaleString('it-IT')} kcal</b> · <b class="text-white">${dayP} g</b> proteine${supp.kcal || supp.p ? `<br><span class="text-gray-500">+ integratori ${supp.kcal} kcal · ${supp.p} g = ${(dayK + supp.kcal).toLocaleString('it-IT')} kcal · ${dayP + supp.p} g</span>` : ''}</p>
            ${lowProtein ? `<p class="text-xs text-gym-goldLight bg-gym-dark border border-gray-800 rounded-xl p-3 mt-3"><i class="fas fa-lightbulb text-gym-gold mr-1"></i>Con queste scelte le proteine sono in media ${weekP} g al giorno, un po' sotto l'obiettivo. ${p.diet === 'vegano' ? 'Aggiungi tofu, tempeh, edamame o un legume in più, oppure una bevanda di soia.' : 'Aggiungi uno yogurt greco, dei fiocchi di latte, un uovo o una porzione di legumi in più.'}</p>` : ''}
            <ul class="text-[11px] text-gray-500 mt-3 space-y-1">
                <li>• Pasta, riso e cereali sono a peso crudo; i legumi sono già cotti.</li>
                <li>• Nei giorni di allenamento fai un pasto o uno spuntino 1-2 ore prima e bevi durante la seduta.</li>
            </ul>
            <div class="grid grid-cols-2 gap-2 mt-4">
                <button type="button" class="f-shop px-4 py-3 rounded-xl bg-gym-gold text-black text-sm font-bold"><i class="fas fa-cart-shopping mr-1"></i> Spesa</button>
                <button type="button" class="f-supp px-4 py-3 rounded-xl border border-gym-gold text-gym-gold text-sm font-bold"><i class="fas fa-capsules mr-1"></i> Integratori${supps.length ? ` (${supps.length})` : ''}</button>
                <button type="button" class="f-regen px-3 py-3 rounded-xl border border-gray-700 text-gray-200 text-sm font-bold hover:border-gym-gold"><i class="fas fa-shuffle mr-1"></i> Nuovo menù</button>
                <button type="button" class="f-edit px-3 py-3 rounded-xl border border-gray-700 text-gray-200 text-sm font-bold hover:border-gym-gold"><i class="fas fa-sliders mr-1"></i> Preferenze</button>
            </div>`);

        body.querySelectorAll('.f-day').forEach(b => { b.onclick = () => openFood(parseInt(b.dataset.day, 10)); });
        body.querySelectorAll('.f-swap').forEach(b => {
            b.onclick = () => {
                if (Menu.swapMeal(menu, foodDay, parseInt(b.dataset.swap, 10))) { saveJSON(MENU_KEY, menu); localStorage.removeItem(SHOP_KEY); openFood(foodDay); }
                else showToast('Non ho altre alternative adatte per questo pasto');
            };
        });
        const regen = () => {
            const m = Menu.generateMenu(menu.prefs, foodProfile() || {}, Date.now() % 2147483647, loadSupps());
            saveJSON(MENU_KEY, m); localStorage.removeItem(SHOP_KEY); foodDay = null; openFood(); showToast('Menù nuovo pronto');
        };
        body.querySelector('.f-regen').onclick = regen;
        const nw = body.querySelector('.f-new'); if (nw) nw.onclick = regen;
        const rs = body.querySelector('.f-restale'); if (rs) rs.onclick = regen;
        body.querySelector('.f-edit').onclick = () => openFoodSetup();
        body.querySelector('.f-shop').onclick = openShopping;
        body.querySelector('.f-supp').onclick = openSupplements;
    }

    function openShopping() {
        const menu = getMenu();
        if (!menu) return;
        const groups = Menu.shoppingList(menu);
        const stored = loadJSON(SHOP_KEY, null);
        const checked = new Set(stored && stored.menu === menu.createdAt ? stored.ids : []);
        const toBuy = groups.map(g => ({ label: g.label, items: g.items.filter(i => !i.have) })).filter(g => g.items.length);
        const have = groups.flatMap(g => g.items.filter(i => i.have));
        const body = openSheet('Lista della spesa', `
            <p class="text-xs text-gray-500 mb-3">Quantità per tutta la settimana. Spunta quello che hai già messo nel carrello.</p>
            ${toBuy.length ? toBuy.map(g => `
                <p class="text-xs text-gym-goldLight mt-4 mb-2">${escapeHtml(g.label)}</p>
                <ul class="space-y-1">${g.items.map(i => `<li><label class="flex items-center gap-3 bg-gym-dark border border-gray-800 rounded-lg px-3 py-2 cursor-pointer">
                    <input type="checkbox" data-id="${escapeHtml(i.id)}" class="shop-item w-5 h-5 accent-yellow-500" ${checked.has(i.id) ? 'checked' : ''}>
                    <span class="flex-1 text-sm ${checked.has(i.id) ? 'line-through text-gray-500' : 'text-white'}">${escapeHtml(i.name)}</span>
                    <span class="text-xs text-gray-400 whitespace-nowrap">${escapeHtml(i.qty)}</span></label></li>`).join('')}</ul>`).join('')
            : '<p class="text-sm text-green-400"><i class="fas fa-check mr-1"></i>Hai già tutto in casa per questa settimana!</p>'}
            ${have.length ? `<details class="mt-4"><summary class="text-xs text-gray-400 cursor-pointer">Già in casa (${have.length}): controlla di averne abbastanza</summary>
                <ul class="mt-2 space-y-1">${have.map(i => `<li class="text-xs text-gray-400 flex justify-between gap-2"><span>${escapeHtml(i.name)}</span><span>${escapeHtml(i.qty)}</span></li>`).join('')}</ul></details>` : ''}
            <p class="text-[11px] text-gray-500 mt-3">Olio, sale, spezie e aglio non sono in lista.</p>
            <div class="grid grid-cols-2 gap-2 mt-4">
                <button type="button" class="s-share px-3 py-3 rounded-xl bg-gym-gold text-black text-sm font-bold"><i class="fas fa-share-nodes mr-1"></i> Condividi</button>
                <button type="button" class="s-back px-3 py-3 rounded-xl border border-gray-700 text-gray-200 text-sm font-bold"><i class="fas fa-utensils mr-1"></i> Menù</button>
            </div>`);
        body.querySelectorAll('.shop-item').forEach(cb => cb.addEventListener('change', () => {
            if (cb.checked) checked.add(cb.dataset.id); else checked.delete(cb.dataset.id);
            saveJSON(SHOP_KEY, { menu: menu.createdAt, ids: [...checked] });
            const label = cb.nextElementSibling;
            label.classList.toggle('line-through', cb.checked); label.classList.toggle('text-gray-500', cb.checked); label.classList.toggle('text-white', !cb.checked);
        }));
        body.querySelector('.s-back').onclick = () => openFood();
        body.querySelector('.s-share').onclick = async () => {
            const text = 'Lista della spesa (GymApp)\n' + toBuy.map(g => `\n${g.label}:\n` + g.items.filter(i => !checked.has(i.id)).map(i => `- ${i.name}: ${i.qty}`).join('\n')).join('\n');
            try {
                if (navigator.share) { await navigator.share({ title: 'Lista della spesa', text }); return; }
                await navigator.clipboard.writeText(text);
                showToast('Lista copiata: incollala dove vuoi');
            } catch (e) { if (!(e && e.name === 'AbortError')) showToast('Non riesco a condividere la lista'); }
        };
    }

    // --- INTEGRATORI ---
    const SUPP_KEY = 'gym_supplements';
    const Supp = self.GymSupplements;
    const loadSupps = () => {
        const list = loadJSON(SUPP_KEY, []);
        if (!Array.isArray(list)) return [];
        return list.filter(x => x && typeof x === 'object' && Supp.CATALOG[x.type]).map(x => {
            const o = Object.assign({}, x);
            ['qty', 'servings', 'kcal', 'p', 'caffeine', 'vitd', 'mg'].forEach(k => { o[k] = Math.max(0, Number(o[k]) || 0); });
            o.when = o.when === 'allenamento' ? 'allenamento' : 'ogni';
            o.unit = o.unit === 'pz' ? 'pz' : 'g';
            return o;
        });
    };

    // Dopo ogni modifica agli integratori il menù ricalcola le porzioni (stessi piatti)
    function refreshMenuWithSupps() {
        const menu = getMenu();
        if (!menu) return;
        Menu.applySupplements(menu, loadSupps(), foodProfile() || {});
        saveJSON(MENU_KEY, menu);
    }

    function suppContext() {
        const prof = foodProfile() || {};
        const t = Menu.computeTargets(prof);
        return { age: prof.age, weight: prof.weight, proteinTarget: t.protein, kcalTarget: t.kcal, foodPrefs: loadJSON(FOOD_PREFS_KEY, null) || {}, days: prof.days };
    }

    function openSupplements() {
        const list = loadSupps();
        const ctx = suppContext();
        const totals = Supp.dailyTotals(list, ctx.days);
        const warnings = Supp.checks(list, totals, ctx);
        const menu = getMenu();
        const whenLabel = s => (s.when === 'allenamento' ? 'nei giorni di allenamento' : 'ogni giorno');
        const qtyLabel = s => `${String(s.servings).replace('.', ',')} × ${String(s.qty).replace('.', ',')} ${s.unit === 'pz' ? (s.qty == 1 ? 'pezzo' : 'pezzi') : 'g'}`;
        const body = openSheet('Integratori', `
            <p class="text-sm text-gray-400 mb-4">Aggiungi quello che usi: calorie e proteine vengono tolte dal menù, che ricalcola le porzioni del cibo. Controllo anche caffeina, vitamina D, magnesio e allergie.</p>
            ${list.length ? `<div class="grid grid-cols-2 gap-2 mb-4">
                <div class="bg-gym-dark rounded-xl p-3 border border-gray-800 text-center"><p class="text-xl font-bold text-white">${totals.kcal}</p><p class="text-xs text-gray-500">kcal al giorno (media)</p></div>
                <div class="bg-gym-dark rounded-xl p-3 border border-gray-800 text-center"><p class="text-xl font-bold text-white">${totals.p} g</p><p class="text-xs text-gray-500">proteine al giorno (media)</p></div>
            </div>` : ''}
            <div class="space-y-2 mb-4">${list.length ? list.map((s, i) => {
                const base = Supp.CATALOG[s.type] || Supp.CATALOG.altro;
                const extra = [s.kcal ? `${Math.round(s.kcal * s.servings)} kcal` : '', s.p ? `${Math.round(s.p * s.servings)} g prot.` : '', s.caffeine ? `${Math.round(s.caffeine * s.servings)} mg caffeina` : '', s.vitd ? `${Math.round(s.vitd * s.servings)} µg vit. D` : '', s.mg ? `${Math.round(s.mg * s.servings)} mg magnesio` : ''].filter(Boolean).join(' · ');
                return `<div class="bg-gym-dark border border-gray-800 rounded-xl p-3 flex items-start gap-3">
                    <span class="text-2xl" aria-hidden="true">${base.icon}</span>
                    <div class="flex-1 min-w-0">
                        <p class="text-sm font-bold text-white">${escapeHtml(s.name || base.n)}</p>
                        <p class="text-xs text-gray-400">${escapeHtml(qtyLabel(s))} · ${escapeHtml(whenLabel(s))}</p>
                        ${extra ? `<p class="text-xs text-gray-500 mt-0.5">${escapeHtml(extra)} al giorno</p>` : '<p class="text-xs text-gray-500 mt-0.5">nessuna caloria</p>'}
                    </div>
                    <button type="button" data-edit="${i}" class="sp-edit text-gray-400 hover:text-gym-gold p-2" aria-label="Modifica ${escapeHtml(s.name || base.n)}"><i class="fas fa-pen"></i></button>
                </div>`;
            }).join('') : '<p class="text-sm text-gray-500 bg-gym-dark border border-gray-800 rounded-xl p-4 text-center">Nessun integratore. Se non ne usi, va benissimo: una dieta varia copre quasi sempre tutto.</p>'}</div>
            <button type="button" class="sp-add w-full px-4 py-3 rounded-xl bg-gym-gold text-black text-sm font-bold mb-4"><i class="fas fa-plus mr-1"></i> Aggiungi integratore</button>
            ${warnings.length ? `<div class="space-y-2 mb-4">${warnings.map(w => `<p class="text-xs rounded-xl p-3 border ${w.level === 'warn' ? 'border-amber-500 text-amber-300 bg-amber-500 bg-opacity-10' : 'border-gray-800 text-gray-300 bg-gym-dark'}"><i class="fas ${w.level === 'warn' ? 'fa-triangle-exclamation' : 'fa-circle-info'} mr-1"></i>${escapeHtml(w.text)}</p>`).join('')}</div>` : ''}
            ${menu && list.length ? `<p class="text-xs text-gray-400 mb-3"><i class="fas fa-utensils text-gym-gold mr-1"></i> Il menù ne tiene conto: dal cibo ${menu.foodTargets && menu.foodTargets.kcal ? `circa ${menu.foodTargets.kcal.toLocaleString('it-IT')} kcal e ` : ''}${menu.foodTargets && menu.foodTargets.protein ? `${menu.foodTargets.protein} g di proteine` : ''} al giorno.</p>` : ''}
            <p class="text-[11px] text-gray-500">Gli integratori non sostituiscono una dieta varia e l'app non suggerisce dosi: segui l'etichetta. Chiedi al medico o al farmacista se prendi farmaci, sei in gravidanza o hai patologie. Limiti di sicurezza: EFSA.</p>
            ${menu ? '<button type="button" class="sp-menu mt-4 w-full px-4 py-3 rounded-xl border border-gray-700 text-gray-200 text-sm font-bold"><i class="fas fa-utensils mr-1"></i> Torna al menù</button>' : ''}`);
        body.querySelector('.sp-add').onclick = () => openSupplementForm(null);
        body.querySelectorAll('.sp-edit').forEach(b => { b.onclick = () => openSupplementForm(parseInt(b.dataset.edit, 10)); });
        const back = body.querySelector('.sp-menu'); if (back) back.onclick = () => openFood();
    }

    function openSupplementForm(index, chosenType) {
        const list = loadSupps();
        const existing = index !== null ? list[index] : null;
        const type = chosenType || (existing && existing.type);
        if (!type) {
            const body = openSheet('Che integratore usi?', `
                <div class="grid grid-cols-2 gap-2">${Object.entries(Supp.CATALOG).map(([id, c]) =>
                    `<button type="button" data-type="${id}" class="sp-type flex items-center gap-2 text-left px-3 py-3 rounded-xl border border-gray-700 hover:border-gym-gold bg-gym-dark"><span class="text-xl" aria-hidden="true">${c.icon}</span><span class="text-sm font-bold text-white leading-tight">${escapeHtml(c.n)}</span></button>`).join('')}</div>
                <button type="button" class="sp-back mt-4 w-full px-4 py-3 rounded-xl border border-gray-700 text-gray-300 text-sm font-bold">Indietro</button>`);
            body.querySelectorAll('.sp-type').forEach(b => { b.onclick = () => openSupplementForm(null, b.dataset.type); });
            body.querySelector('.sp-back').onclick = openSupplements;
            return;
        }
        const c = Supp.CATALOG[type];
        const v = existing || { type, name: c.n, qty: c.qty, unit: c.unit, servings: 1, when: 'ogni', kcal: c.kcal, p: c.p, caffeine: c.caffeine || 0, vitd: c.vitd || 0, mg: c.mg || 0 };
        const inputCls = 'w-full bg-gym-dark border border-gray-700 rounded-xl px-3 py-3 text-white text-sm focus:border-gym-gold focus:outline-none';
        const numField = (cls, label, val, hint) => `<label class="block"><span class="text-xs text-gray-400">${label}</span><input type="text" inputmode="decimal" class="${cls} ${inputCls} mt-1" value="${escapeHtml(String(val ?? '').replace('.', ','))}">${hint ? `<span class="text-[11px] text-gray-500">${hint}</span>` : ''}</label>`;
        const showCaf = type === 'preworkout' || type === 'caffeina' || (existing && existing.caffeine);
        const showVitD = type === 'vitamina_d' || type === 'multivitaminico';
        const showMg = type === 'magnesio';
        const body = openSheet(existing ? 'Modifica integratore' : c.n, `
            <p class="text-xs text-gray-400 mb-4">${c.icon} ${escapeHtml(c.note)}</p>
            <label class="block mb-3"><span class="text-xs text-gray-400">Nome (facoltativo, es. la marca)</span><input type="text" class="sf-name ${inputCls} mt-1" value="${escapeHtml(v.name || '')}"></label>
            <div class="grid grid-cols-2 gap-2 mb-3">
                ${numField('sf-qty', `Porzione (${c.unit === 'pz' ? 'pezzi o capsule' : 'grammi'})`, v.qty)}
                ${numField('sf-servings', 'Porzioni al giorno', v.servings)}
            </div>
            <p class="text-xs text-gray-400 mb-2">Quando la prendi?</p>
            <div class="mb-4">${chipGroup('when', [['ogni', 'Ogni giorno'], ['allenamento', 'Solo nei giorni di allenamento']], v.when)}</div>
            <p class="text-xs text-gym-goldLight mb-2">Per porzione, dall'etichetta:</p>
            <div class="grid grid-cols-2 gap-2 mb-3">
                ${numField('sf-kcal', 'Calorie (kcal)', v.kcal)}
                ${numField('sf-p', 'Proteine (g)', v.p)}
                ${showCaf ? numField('sf-caf', 'Caffeina (mg)', v.caffeine) : ''}
                ${showVitD ? numField('sf-vitd', 'Vitamina D (µg)', v.vitd, '1000 UI = 25 µg') : ''}
                ${showMg ? numField('sf-mg', 'Magnesio (mg)', v.mg) : ''}
            </div>
            <p class="sf-error text-sm text-red-400 mb-3 hidden"></p>
            <button type="button" class="sf-save w-full px-4 py-3 rounded-xl bg-gym-gold text-black text-sm font-bold">Salva</button>
            ${existing ? '<button type="button" class="sf-del w-full mt-2 px-4 py-3 rounded-xl text-red-400 text-sm font-bold"><i class="fas fa-trash mr-1"></i> Elimina</button>' : ''}
            <button type="button" class="sf-back w-full mt-2 px-4 py-3 rounded-xl border border-gray-700 text-gray-300 text-sm font-bold">Annulla</button>`);
        const state = { when: v.when };
        wireChips(body, state);
        const val = cls => { const el = body.querySelector('.' + cls); return el ? num(el.value) : 0; };
        body.querySelector('.sf-save').onclick = () => {
            const err = body.querySelector('.sf-error');
            const rec = {
                type, name: body.querySelector('.sf-name').value.trim() || c.n, unit: c.unit,
                qty: val('sf-qty') || c.qty, servings: val('sf-servings'), when: state.when,
                kcal: val('sf-kcal'), p: val('sf-p'), caffeine: val('sf-caf'), vitd: val('sf-vitd'), mg: val('sf-mg')
            };
            if (!(rec.servings > 0 && rec.servings <= 10)) { err.textContent = 'Scrivi quante porzioni prendi al giorno (es. 1 o 0,5).'; err.classList.remove('hidden'); return; }
            if (rec.kcal > 1500 || rec.p > 100 || rec.caffeine > 1000) { err.textContent = 'Controlla i valori: sembrano troppo alti per una porzione.'; err.classList.remove('hidden'); return; }
            const all = loadSupps();
            if (existing) all[index] = rec; else all.push(rec);
            saveJSON(SUPP_KEY, all);
            refreshMenuWithSupps();
            openSupplements();
            if (getMenu() && (rec.kcal || rec.p)) showToast('Porzioni del menù ricalcolate');
        };
        const del = body.querySelector('.sf-del');
        if (del) del.onclick = () => { const all = loadSupps(); all.splice(index, 1); saveJSON(SUPP_KEY, all); refreshMenuWithSupps(); openSupplements(); };
        body.querySelector('.sf-back').onclick = openSupplements;
    }

    $('foodBtn').onclick = () => { closeSidebar(); openFood(); };

    // --- TIMER A INTERVALLI (Tabata, HIIT, circuiti) ---
    const INTERVAL_PRESETS = [
        { id: 'tabata', label: 'Tabata', hint: '20" lavoro · 10" pausa · 8 giri', work: 20, rest: 10, rounds: 8 },
        { id: 'hiit40', label: '40 / 20', hint: '40" lavoro · 20" pausa · 6 giri', work: 40, rest: 20, rounds: 6 },
        { id: 'hiit30', label: '30 / 30', hint: '30" lavoro · 30" pausa · 10 giri', work: 30, rest: 30, rounds: 10 },
        { id: 'emom', label: 'EMOM 10\'', hint: 'un giro ogni minuto · 10 minuti', work: 60, rest: 0, rounds: 10 }
    ];
    const INTERVAL_KEY = 'gym_interval_last';

    function tone(freq, ms, vol = 0.22) {
        try {
            unlockAudio();
            if (!audioCtx) return;
            const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
            osc.type = 'sine'; osc.frequency.value = freq;
            const t = audioCtx.currentTime;
            gain.gain.setValueAtTime(vol, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000);
            osc.connect(gain); gain.connect(audioCtx.destination);
            osc.start(t); osc.stop(t + ms / 1000);
        } catch (e) { /* audio non disponibile */ }
    }

    // Dagli esercizi a tempo ("4 serie · 30s · rec 30s") ricava un timer
    function intervalFromExercise(ex) {
        const reps = String(ex.reps || '');
        if (/min/i.test(reps)) return null;
        const m = reps.match(/(\d+)\s*(?:-\s*\d+\s*)?(?:s|sec|")\b/i);
        if (!m) return null;
        const work = parseInt(m[1], 10);
        if (!(work >= 5 && work <= 600)) return null;
        return { work, rest: parseRestToSeconds(ex.rest) || 0, rounds: Math.min(30, Math.max(1, parseInt(ex.sets, 10) || 3)), name: ex.name };
    }

    function openIntervalSetup(prefill) {
        const last = loadJSON(INTERVAL_KEY, null) || {};
        const v = Object.assign({ work: 30, rest: 30, rounds: 8, prep: 10 }, last, prefill || {});
        const inputCls = 'w-full bg-gym-dark border border-gray-700 rounded-xl px-3 py-3 text-white text-center text-lg font-bold focus:border-gym-gold focus:outline-none';
        const body = openSheet('Timer a intervalli', `
            ${prefill && prefill.name ? `<p class="text-sm text-gym-goldLight mb-3"><i class="fas fa-dumbbell mr-1"></i>${escapeHtml(prefill.name)}</p>` : '<p class="text-sm text-gray-400 mb-3">Per circuiti, HIIT, Tabata e plank: scegli uno schema o impostalo tu.</p>'}
            <div class="grid grid-cols-2 gap-2 mb-5">${INTERVAL_PRESETS.map(p => `<button type="button" data-preset="${p.id}" class="it-preset text-left px-3 py-3 rounded-xl border border-gray-700 hover:border-gym-gold bg-gym-dark"><span class="block text-sm font-bold text-white">${escapeHtml(p.label)}</span><span class="block text-[11px] text-gray-400">${escapeHtml(p.hint)}</span></button>`).join('')}</div>
            <div class="grid grid-cols-2 gap-3 mb-3">
                <label class="block"><span class="text-xs text-gray-400">Lavoro (secondi)</span><input type="text" inputmode="numeric" class="it-work ${inputCls} mt-1" value="${v.work}"></label>
                <label class="block"><span class="text-xs text-gray-400">Pausa (secondi)</span><input type="text" inputmode="numeric" class="it-rest ${inputCls} mt-1" value="${v.rest}"></label>
                <label class="block"><span class="text-xs text-gray-400">Giri</span><input type="text" inputmode="numeric" class="it-rounds ${inputCls} mt-1" value="${v.rounds}"></label>
                <label class="block"><span class="text-xs text-gray-400">Preparazione (secondi)</span><input type="text" inputmode="numeric" class="it-prep ${inputCls} mt-1" value="${v.prep}"></label>
            </div>
            <p class="it-total text-xs text-gray-400 text-center mb-4"></p>
            <p class="it-error text-sm text-red-400 mb-3 hidden"></p>
            <button type="button" class="it-start w-full px-6 py-4 rounded-full bg-gym-gold text-black font-bold shadow-gold"><i class="fas fa-play mr-2"></i>Avvia</button>
            <p class="text-[11px] text-gray-500 mt-3 text-center">Bip negli ultimi 3 secondi di ogni fase e vibrazione al cambio. Lo schermo resta acceso.</p>`);
        const get = cls => parseInt(body.querySelector('.' + cls).value, 10);
        const updateTotal = () => {
            const w = get('it-work') || 0, r = get('it-rest') || 0, n = get('it-rounds') || 0, pr = get('it-prep') || 0;
            const tot = pr + n * w + Math.max(0, n - 1) * r;
            body.querySelector('.it-total').textContent = tot > 0 ? `Durata totale: ${formatTime(tot)}` : '';
        };
        body.querySelectorAll('input').forEach(i => i.addEventListener('input', updateTotal));
        updateTotal();
        body.querySelectorAll('.it-preset').forEach(b => {
            b.onclick = () => {
                const p = INTERVAL_PRESETS.find(x => x.id === b.dataset.preset);
                body.querySelector('.it-work').value = p.work; body.querySelector('.it-rest').value = p.rest; body.querySelector('.it-rounds').value = p.rounds;
                updateTotal();
            };
        });
        body.querySelector('.it-start').onclick = () => {
            const cfg = { work: get('it-work'), rest: get('it-rest') || 0, rounds: get('it-rounds'), prep: get('it-prep') || 0 };
            const err = body.querySelector('.it-error');
            if (!(cfg.work >= 5 && cfg.work <= 3600) || !(cfg.rounds >= 1 && cfg.rounds <= 100) || cfg.rest < 0 || cfg.rest > 3600 || cfg.prep < 0 || cfg.prep > 120) {
                err.textContent = 'Controlla i valori: lavoro da 5 secondi in su, da 1 a 100 giri.'; err.classList.remove('hidden'); return;
            }
            saveJSON(INTERVAL_KEY, cfg);
            closeSheet();
            runInterval(cfg, prefill && prefill.name);
        };
    }

    function runInterval(cfg, name) {
        unlockAudio();
        stopRestTimer();
        const segments = [];
        if (cfg.prep) segments.push({ phase: 'prep', dur: cfg.prep, round: 1 });
        for (let r = 1; r <= cfg.rounds; r++) {
            segments.push({ phase: 'work', dur: cfg.work, round: r });
            if (cfg.rest && r < cfg.rounds) segments.push({ phase: 'rest', dur: cfg.rest, round: r });
        }
        const total = segments.reduce((s, x) => s + x.dur, 0);
        const LABEL = { prep: 'Preparati', work: 'Lavoro', rest: 'Pausa' };
        const COLOR = { prep: '#3b82f6', work: '#D4AF37', rest: '#374151' };
        const ov = document.createElement('div');
        ov.className = 'fixed inset-0 z-50 flex flex-col items-center justify-between text-center p-6 safe-top safe-pad-bottom transition-colors duration-500';
        ov.setAttribute('role', 'timer');
        ov.innerHTML = `
            <div class="w-full flex justify-between items-center">
                <p class="iv-name text-sm font-bold opacity-80 truncate"></p>
                <button type="button" class="iv-stop w-11 h-11 rounded-full bg-black bg-opacity-30 text-xl" aria-label="Ferma il timer"><i class="fas fa-times"></i></button>
            </div>
            <div>
                <p class="iv-phase text-3xl font-bold uppercase tracking-widest"></p>
                <p class="iv-time font-bold leading-none my-4 tabular-nums" style="font-size:min(32vw,11rem)">00:00</p>
                <p class="iv-round text-xl font-bold"></p>
                <p class="iv-next text-sm opacity-80 mt-2"></p>
            </div>
            <div class="w-full max-w-sm">
                <div class="h-2 rounded-full bg-black bg-opacity-30 overflow-hidden mb-2"><div class="iv-bar h-full bg-white bg-opacity-80 rounded-full" style="width:0%"></div></div>
                <p class="iv-left text-xs opacity-80 mb-4"></p>
                <button type="button" class="iv-pause w-full px-6 py-4 rounded-full bg-black bg-opacity-30 font-bold text-lg"><i class="fas fa-pause mr-2"></i>Pausa</button>
            </div>`;
        document.body.appendChild(ov);
        ov.querySelector('.iv-name').textContent = name || 'Timer a intervalli';
        const $q = c => ov.querySelector(c);
        let startAt = Date.now(), pausedAt = 0, pausedTotal = 0, lastIdx = -1, lastSec = -1, timer = null, done = false;
        requestWakeLock();
        const elapsed = () => ((pausedAt || Date.now()) - startAt - pausedTotal) / 1000;
        function finish() {
            done = true;
            clearInterval(timer);
            tone(660, 180); setTimeout(() => tone(880, 180), 220); setTimeout(() => tone(1100, 400), 440);
            if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 400]);
            ov.style.background = '#14532d'; ov.style.color = '#fff';
            $q('.iv-phase').textContent = 'Finito! 🎉';
            $q('.iv-time').textContent = formatTime(total);
            $q('.iv-round').textContent = `${cfg.rounds} giri completati`;
            $q('.iv-next').textContent = '';
            $q('.iv-left').textContent = '';
            $q('.iv-bar').style.width = '100%';
            $q('.iv-pause').innerHTML = '<i class="fas fa-check mr-2"></i>Chiudi';
        }
        function tick() {
            const t = elapsed();
            if (t >= total) { finish(); return; }
            let acc = 0, idx = 0;
            while (idx < segments.length && acc + segments[idx].dur <= t) { acc += segments[idx].dur; idx++; }
            const seg = segments[idx];
            const left = Math.ceil(seg.dur - (t - acc));
            if (idx !== lastIdx) {
                lastIdx = idx;
                ov.style.background = COLOR[seg.phase];
                ov.style.color = seg.phase === 'work' ? '#000' : '#fff';
                $q('.iv-phase').textContent = LABEL[seg.phase];
                $q('.iv-round').textContent = seg.phase === 'prep' ? `${cfg.rounds} giri` : `Giro ${seg.round} di ${cfg.rounds}`;
                const next = segments[idx + 1];
                $q('.iv-next').textContent = next ? `Poi: ${LABEL[next.phase].toLowerCase()} ${next.dur}"` : 'Ultimo sforzo!';
                if (idx > 0) { tone(seg.phase === 'work' ? 1000 : 600, 450); if (navigator.vibrate) navigator.vibrate(seg.phase === 'work' ? [300] : [150, 80, 150]); }
            }
            if (left !== lastSec) {
                lastSec = left;
                $q('.iv-time').textContent = formatTime(left);
                if (left <= 3 && left >= 1) tone(800, 120, 0.15);
            }
            $q('.iv-bar').style.width = `${Math.min(100, (t / total) * 100)}%`;
            $q('.iv-left').textContent = `Tempo rimanente: ${formatTime(Math.ceil(total - t))}`;
        }
        function close() { clearInterval(timer); ov.remove(); }
        $q('.iv-stop').onclick = close;
        $q('.iv-pause').onclick = () => {
            if (done) { close(); return; }
            if (pausedAt) {
                pausedTotal += Date.now() - pausedAt; pausedAt = 0;
                $q('.iv-pause').innerHTML = '<i class="fas fa-pause mr-2"></i>Pausa';
            } else {
                pausedAt = Date.now();
                $q('.iv-pause').innerHTML = '<i class="fas fa-play mr-2"></i>Riprendi';
            }
        };
        timer = setInterval(tick, 200);
        tick();
    }

    // --- CONDIVISIONE DELLA SCHEDA (file, link, QR) ---
    // Si condivide solo la scheda: esercizi, serie, ripetizioni, recuperi e note.
    // Mai pesi, storico, età, peso corporeo, allergie o altri dati personali.
    const SHARE_MAX_LINK = 8000, SHARE_MAX_QR = 650, SHARE_MAX_JSON = 2 * 1024 * 1024;
    const userError = msg => Object.assign(new Error(msg), { user: true }); // messaggi pensati per chi usa l'app
    const b64url = bytes => { let s = ''; bytes.forEach(b => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
    const unb64url = str => { const s = str.replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(s + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0)); };

    async function streamBytes(stream, limit) {
        const reader = stream.getReader();
        const chunks = []; let size = 0;
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.length;
            if (size > limit) { reader.cancel(); throw userError('Scheda troppo grande.'); }
            chunks.push(value);
        }
        const out = new Uint8Array(size); let o = 0;
        chunks.forEach(c => { out.set(c, o); o += c.length; });
        return out;
    }
    async function packScheda(obj) {
        const bytes = new TextEncoder().encode(JSON.stringify(obj));
        if ('CompressionStream' in window) {
            const z = await streamBytes(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw')), SHARE_MAX_JSON);
            return 'z' + b64url(z);
        }
        return 'u' + b64url(bytes);
    }
    async function unpackScheda(code) {
        if (!code || code.length > 200000) throw userError('Link non valido.');
        const kind = code[0], raw = unb64url(code.slice(1));
        let bytes;
        if (kind === 'z') {
            if (!('DecompressionStream' in window)) throw userError('Questo browser è troppo vecchio per aprire il link: chiedi il file della scheda.');
            bytes = await streamBytes(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')), SHARE_MAX_JSON);
        } else if (kind === 'u') bytes = raw;
        else throw userError('Link non valido.');
        return JSON.parse(new TextDecoder().decode(bytes));
    }

    // Formato compatto per link e QR: [sezione, [[giorno, [[nome, serie, rip, recupero, note, video]]]]]
    function compactPayload(p, withNotes) {
        return { app: 'GymApp', kind: 'scheda', format: 2, title: p.title || '', t: p.sections.map(s => [s.sectionName, s.days.map(d => [d.name, d.exercises.map(e => {
            const row = [e.name, e.sets, e.reps, e.rest];
            if (withNotes && (e.notes || e.videoId)) row.push(e.notes || '', e.videoId || '');
            return row;
        })])]) };
    }
    function expandPayload(o) {
        if (!o || !Array.isArray(o.t)) return o;
        const str = v => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
        return { app: o.app, kind: o.kind, title: o.title, sections: o.t.filter(Array.isArray).map(s => ({ sectionName: str(s[0]), days: (Array.isArray(s[1]) ? s[1] : []).filter(Array.isArray).map(d => ({ name: str(d[0]), exercises: (Array.isArray(d[1]) ? d[1] : []).filter(Array.isArray).map(e => ({ name: str(e[0]), sets: str(e[1]), reps: str(e[2]), rest: str(e[3]), notes: str(e[4]), videoId: str(e[5]) })) })) })) };
    }

    function schedaPayload() {
        const plan = loadJSON(PLAN_KEY, null);
        return {
            app: 'GymApp', kind: 'scheda', format: 1, version: APP_VERSION, sharedAt: new Date().toISOString(),
            title: plan && plan.advice ? plan.advice.summary : '',
            // solo struttura degli allenamenti: niente pesi né dati personali
            sections: sectionsData.map(s => ({ sectionName: s.sectionName, days: s.days.map(d => ({ name: d.name, exercises: d.exercises.map(e => ({ name: e.name, sets: e.sets, reps: e.reps, rest: e.rest, notes: e.notes, videoId: e.videoId })) })) }))
        };
    }

    async function openShare() {
        if (!sectionsData.length) { showToast('Prima carica o crea una scheda'); return; }
        const payload = schedaPayload();
        const exCount = payload.sections.reduce((n, s) => n + s.days.reduce((m, d) => m + d.exercises.length, 0), 0);
        const base = `${location.origin}${location.pathname}#scheda=`;
        let link = '', qrLink = '';
        try {
            link = base + await packScheda(compactPayload(payload, true));
            qrLink = base + await packScheda(compactPayload(payload, false)); // il QR porta solo gli esercizi, senza note
        } catch (e) { link = ''; }
        const linkOk = link && link.length <= SHARE_MAX_LINK;
        const qrOk = linkOk && qrLink.length <= SHARE_MAX_QR && typeof qrcode === 'function';
        const body = openSheet('Condividi la scheda', `
            <p class="text-sm text-gray-300 mb-1">${payload.sections.length} ${payload.sections.length === 1 ? 'sezione' : 'sezioni'} · ${exCount} esercizi</p>
            <p class="text-xs text-gray-500 mb-4"><i class="fas fa-lock text-gym-gold mr-1"></i>Condividi solo gli esercizi: pesi, storico, età, peso e allergie restano sul tuo telefono.</p>
            <button type="button" class="sh-file w-full px-4 py-3 rounded-xl bg-gym-gold text-black text-sm font-bold mb-2"><i class="fas fa-file-export mr-1"></i> Invia come file (WhatsApp, email...)</button>
            ${linkOk ? `<button type="button" class="sh-link w-full px-4 py-3 rounded-xl border border-gym-gold text-gym-gold text-sm font-bold mb-2"><i class="fas fa-link mr-1"></i> Condividi il link</button>` : `<p class="text-xs text-gray-500 mb-2">La scheda è troppo lunga per un link: usa il file.</p>`}
            ${qrOk ? `<div class="sh-qr bg-white rounded-xl p-2 mt-3 mx-auto qr-box" role="img" aria-label="Codice QR della scheda"></div><p class="text-xs text-gray-400 text-center mt-2">Fai inquadrare il codice con la fotocamera: si apre GymApp con la scheda (senza le note: per quelle usa il link o il file).</p>` : (linkOk ? '<p class="text-xs text-gray-500 mt-2"><i class="fas fa-qrcode mr-1"></i>Il codice QR c\'è solo per le schede brevi, perché quelle lunghe non si leggono bene con la fotocamera: usa il link o il file.</p>' : '')}
            <p class="text-[11px] text-gray-500 mt-4">Chi riceve la scheda la apre con GymApp: dal link, dal QR o caricando il file dalla schermata iniziale.</p>`);
        if (qrOk) {
            try {
                const qr = qrcode(0, 'L');
                qr.addData(qrLink, 'Byte');
                qr.make();
                // SVG vettoriale: nitido a qualsiasi dimensione, quindi leggibile dalla fotocamera
                body.querySelector('.sh-qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
                const svg = body.querySelector('.sh-qr svg');
                if (svg) { svg.setAttribute('width', '100%'); svg.setAttribute('height', '100%'); svg.setAttribute('shape-rendering', 'crispEdges'); }
            } catch (e) { const q = body.querySelector('.sh-qr'); if (q) q.remove(); }
        }
        body.querySelector('.sh-file').onclick = async () => {
            const file = new File([JSON.stringify(payload)], `GymApp-scheda-${dayStr()}.json`, { type: 'application/json' });
            try {
                if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'La mia scheda GymApp' }); return; }
            } catch (e) { if (e && e.name === 'AbortError') return; }
            const url = URL.createObjectURL(file);
            const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            showToast('File della scheda scaricato');
        };
        const lb = body.querySelector('.sh-link');
        if (lb) lb.onclick = async () => {
            try {
                if (navigator.share) { await navigator.share({ title: 'La mia scheda GymApp', text: 'Ecco la mia scheda di allenamento: aprila con GymApp', url: link }); return; }
                await navigator.clipboard.writeText(link);
                showToast('Link copiato: incollalo dove vuoi');
            } catch (e) { if (!(e && e.name === 'AbortError')) showToast('Non riesco a condividere il link'); }
        };
    }

    // Importa una scheda ricevuta (da link, QR o file), dopo averla controllata
    function importSharedScheda(obj) {
        const clean = sanitizeData(expandPayload(obj));
        if (!clean || clean.app !== 'GymApp' || clean.kind !== 'scheda') throw userError('Non è una scheda di GymApp.');
        const sections = normalizeSections(clean.sections).slice(0, 24);
        sections.forEach(s => { s.days = s.days.slice(0, 14); s.days.forEach(d => { d.exercises = d.exercises.slice(0, 40); }); });
        if (!sections.length) throw userError('La scheda ricevuta è vuota.');
        const exCount = sections.reduce((n, s) => n + s.days.reduce((m, d) => m + d.exercises.length, 0), 0);
        const label = clean.title ? `"${clean.title}"` : 'ricevuta';
        if (!confirm(`Vuoi aprire la scheda ${label}? (${sections.length} ${sections.length === 1 ? 'sezione' : 'sezioni'}, ${exCount} esercizi)\n\nSostituisce la scheda attuale; pesi, record e storico restano.`)) return false;
        setsProgress = {};
        saveProgress();
        localStorage.removeItem(PLAN_KEY);
        saveSectionsToStorage(sections);
        loadSavedBtn.classList.remove('hidden');
        closeSheet();
        renderSections(sections, 0, 0);
        showToast('Scheda aperta 💪');
        return true;
    }

    async function checkSharedLink() {
        const m = location.hash.match(/^#scheda=([A-Za-z0-9_-]+)$/);
        if (!m) return;
        history.replaceState(null, '', location.pathname + location.search); // il link non resta nella barra
        try { importSharedScheda(await unpackScheda(m[1])); }
        catch (e) { showToast(e && e.user ? e.message : 'Il link della scheda non è valido o è incompleto: chiedi di rimandarlo.'); }
    }

    // --- MISURE DEL CORPO E FOTO DEI PROGRESSI ---
    const MEAS_KEY = 'gym_measures';
    const MEASURES = [['vita', 'Vita'], ['fianchi', 'Fianchi'], ['petto', 'Petto'], ['braccio', 'Braccio'], ['coscia', 'Coscia']];
    let measChart = 'vita';

    function loadMeasures() {
        const list = loadJSON(MEAS_KEY, []);
        return (Array.isArray(list) ? list : []).filter(e => e && typeof e.d === 'string').sort((a, b) => (a.d < b.d ? -1 : 1));
    }

    function measuresCardHtml() {
        const list = loadMeasures();
        const first = list[0], last = list[list.length - 1];
        const rows = last ? MEASURES.filter(([k]) => typeof last[k] === 'number').map(([k, label]) => {
            const delta = first && typeof first[k] === 'number' && first !== last ? Math.round((last[k] - first[k]) * 10) / 10 : null;
            const dtxt = delta === null || delta === 0 ? '' : `<span class="text-xs ${delta < 0 ? 'text-green-400' : 'text-gym-goldLight'}"> ${delta > 0 ? '+' : ''}${String(delta).replace('.', ',')}</span>`;
            return `<div class="bg-gym-card rounded-lg px-2 py-2 text-center border border-gray-800"><p class="text-[11px] text-gray-500">${label}</p><p class="text-sm font-bold text-white">${String(last[k]).replace('.', ',')}<span class="text-xs text-gray-500"> cm</span>${dtxt}</p></div>`;
        }).join('') : '';
        return `
            <div class="bg-gym-dark rounded-xl p-4 border border-gray-800 mb-4">
                <div class="flex justify-between items-center mb-2">
                    <p class="text-sm font-bold text-white"><i class="fas fa-ruler text-gym-gold mr-1"></i> Misure del corpo</p>
                    <button type="button" class="ms-add px-3 py-1.5 rounded-lg bg-gym-gold text-black text-xs font-bold"><i class="fas fa-plus mr-1"></i>Misura</button>
                </div>
                ${last ? `<p class="text-[11px] text-gray-500 mb-2">Ultima misurazione: ${escapeHtml(fmtDay(last.d))}${first !== last ? ` · differenza dalla prima (${escapeHtml(fmtDay(first.d))})` : ''}</p>
                <div class="grid grid-cols-3 gap-2 mb-3">${rows}</div>
                <div class="flex flex-wrap gap-1 mb-2">${MEASURES.map(([k, label]) => `<button type="button" data-meas="${k}" class="ms-chip px-2 py-1 rounded-full text-[11px] font-bold border ${k === measChart ? 'bg-gym-gold text-black border-gym-gold' : 'border-gray-700 text-gray-400'}">${label}</button>`).join('')}</div>
                <div class="ms-chart"></div>` : '<p class="text-xs text-gray-500">Misura vita, fianchi, petto, braccio e coscia ogni 2-4 settimane, la mattina: spesso cambiano anche quando la bilancia è ferma.</p>'}
            </div>`;
    }

    function wireMeasures(body) {
        const add = body.querySelector('.ms-add');
        if (add) add.onclick = openMeasureForm;
        body.querySelectorAll('.ms-chip').forEach(b => { b.onclick = () => { measChart = b.dataset.meas; openProgress(); }; });
        const slot = body.querySelector('.ms-chart');
        if (slot) {
            const pts = loadMeasures().filter(e => typeof e[measChart] === 'number').slice(-20).map(e => ({ label: fmtDay(e.d), y: e[measChart] }));
            slot.appendChild(lineChart(pts, 'cm', 'Il grafico compare dalla seconda misurazione.'));
        }
    }

    function openMeasureForm() {
        const last = loadMeasures().slice(-1)[0] || {};
        const inputCls = 'w-full bg-gym-dark border border-gray-700 rounded-xl px-3 py-3 text-white text-center font-bold focus:border-gym-gold focus:outline-none';
        const body = openSheet('Nuove misure', `
            <p class="text-xs text-gray-400 mb-4">In centimetri, con il metro da sarta appoggiato senza stringere. Lascia vuoto quello che non misuri.</p>
            <div class="grid grid-cols-2 gap-3 mb-4">${MEASURES.map(([k, label]) => `<label class="block"><span class="text-xs text-gray-400">${label}</span><input type="text" inputmode="decimal" data-k="${k}" class="ms-in ${inputCls} mt-1" placeholder="${typeof last[k] === 'number' ? String(last[k]).replace('.', ',') : 'cm'}"></label>`).join('')}</div>
            <ul class="text-[11px] text-gray-500 mb-4 space-y-0.5">
                <li>• Vita: all'altezza dell'ombelico · Fianchi: nel punto più largo dei glutei</li>
                <li>• Petto: all'altezza dei capezzoli · Braccio e coscia: nel punto più largo, sempre lo stesso lato</li>
            </ul>
            <p class="ms-error text-sm text-red-400 mb-3 hidden"></p>
            <button type="button" class="ms-save w-full px-4 py-3 rounded-xl bg-gym-gold text-black text-sm font-bold">Salva</button>
            <button type="button" class="ms-back w-full mt-2 px-4 py-3 rounded-xl border border-gray-700 text-gray-300 text-sm font-bold">Annulla</button>`);
        body.querySelector('.ms-save').onclick = () => {
            const rec = { d: dayStr() };
            let any = false, bad = false;
            body.querySelectorAll('.ms-in').forEach(i => {
                if (!i.value.trim()) return;
                const v = num(i.value);
                if (!(v >= 10 && v <= 250)) bad = true; else { rec[i.dataset.k] = Math.round(v * 10) / 10; any = true; }
            });
            const err = body.querySelector('.ms-error');
            if (bad) { err.textContent = 'Scrivi le misure in centimetri (tra 10 e 250).'; err.classList.remove('hidden'); return; }
            if (!any) { err.textContent = 'Scrivi almeno una misura.'; err.classList.remove('hidden'); return; }
            const list = loadMeasures().filter(e => e.d !== rec.d);
            list.push(rec);
            saveJSON(MEAS_KEY, list);
            showToast('Misure salvate');
            openProgress();
        };
        body.querySelector('.ms-back').onclick = openProgress;
    }

    // Foto: ridimensionate e salvate solo sul telefono (IndexedDB, archivio "photos")
    async function compressPhoto(file) {
        const url = URL.createObjectURL(file);
        try {
            const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error('Immagine non leggibile')); i.src = url; });
            const scale = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.naturalWidth * scale); canvas.height = Math.round(img.naturalHeight * scale);
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            return await new Promise(resolve => canvas.toBlob(b => resolve(b || file), 'image/jpeg', 0.82));
        } finally { URL.revokeObjectURL(url); }
    }

    const photoUrls = new Map();
    const photoUrl = (key, blob) => { if (!photoUrls.has(key)) photoUrls.set(key, URL.createObjectURL(blob)); return photoUrls.get(key); };

    async function photosCardHtml() {
        let photos = [];
        try { photos = await MediaStore.photos(); } catch (e) { /* archivio non disponibile */ }
        photos.sort((a, b) => (a.value.d < b.value.d ? -1 : a.value.d > b.value.d ? 1 : a.key < b.key ? -1 : 1));
        return `
            <div class="bg-gym-dark rounded-xl p-4 border border-gray-800 mb-4">
                <div class="flex justify-between items-center mb-2">
                    <p class="text-sm font-bold text-white"><i class="fas fa-camera text-gym-gold mr-1"></i> Foto dei progressi</p>
                    <label class="px-3 py-1.5 rounded-lg bg-gym-gold text-black text-xs font-bold cursor-pointer"><i class="fas fa-plus mr-1"></i>Foto<input type="file" accept="image/*" class="ph-input hidden"></label>
                </div>
                <p class="text-[11px] text-gray-500 mb-3"><i class="fas fa-lock mr-1"></i>Restano solo su questo telefono. Consiglio: stessa luce, stessa posa, ogni 2-4 settimane.</p>
                ${photos.length ? `<div class="grid grid-cols-3 gap-2">${photos.map(p => `<button type="button" data-photo="${escapeHtml(p.key)}" class="ph-open relative aspect-square rounded-lg overflow-hidden bg-gray-900"><img src="${escapeHtml(photoUrl(p.key, p.value.blob))}" alt="Foto del ${escapeHtml(fmtDay(p.value.d))}" class="w-full h-full object-cover"><span class="absolute bottom-0 inset-x-0 text-[10px] bg-black bg-opacity-60 text-white py-0.5">${escapeHtml(fmtDay(p.value.d))}</span></button>`).join('')}</div>
                ${photos.length >= 2 ? '<button type="button" class="ph-compare mt-3 w-full px-3 py-2 rounded-lg border border-gym-gold text-gym-gold text-xs font-bold"><i class="fas fa-table-columns mr-1"></i> Confronta la prima e l\'ultima</button>' : ''}` : ''}
            </div>`;
    }

    function wirePhotos(body) {
        const input = body.querySelector('.ph-input');
        if (input) input.addEventListener('change', async () => {
            const file = input.files[0]; input.value = '';
            if (!file || !/^image\//.test(file.type)) return;
            try {
                const blob = await compressPhoto(file);
                await MediaStore.putPhoto(`p${Date.now()}`, { d: dayStr(), blob });
                showToast('Foto salvata sul telefono');
                openProgress();
            } catch (e) { showToast('Non riesco a salvare la foto'); }
        });
        body.querySelectorAll('.ph-open').forEach(b => { b.onclick = () => openPhoto(b.dataset.photo); });
        const cmp = body.querySelector('.ph-compare');
        if (cmp) cmp.onclick = () => openPhotoCompare();
    }

    async function openPhoto(key) {
        const photos = await MediaStore.photos();
        const p = photos.find(x => x.key === key);
        if (!p) return;
        const body = openSheet(`Foto del ${fmtDay(p.value.d)}`, `
            <img src="${escapeHtml(photoUrl(p.key, p.value.blob))}" alt="" class="w-full rounded-xl mb-4">
            <div class="grid grid-cols-2 gap-2">
                <button type="button" class="pv-back px-3 py-3 rounded-xl border border-gray-700 text-gray-200 text-sm font-bold">Indietro</button>
                <button type="button" class="pv-del px-3 py-3 rounded-xl border border-red-500 text-red-300 text-sm font-bold"><i class="fas fa-trash mr-1"></i> Elimina</button>
            </div>`);
        body.querySelector('.pv-back').onclick = openProgress;
        body.querySelector('.pv-del').onclick = async () => {
            if (!confirm('Elimino questa foto?')) return;
            await MediaStore.delPhoto(key);
            if (photoUrls.has(key)) { URL.revokeObjectURL(photoUrls.get(key)); photoUrls.delete(key); }
            openProgress();
        };
    }

    async function openPhotoCompare() {
        const photos = (await MediaStore.photos()).sort((a, b) => (a.value.d < b.value.d ? -1 : a.value.d > b.value.d ? 1 : a.key < b.key ? -1 : 1));
        const a = photos[0], b = photos[photos.length - 1];
        const days = Math.round((new Date(b.value.d) - new Date(a.value.d)) / 86400000);
        const body = openSheet('Prima e dopo', `
            <div class="grid grid-cols-2 gap-2">
                ${[a, b].map(p => `<figure><img src="${escapeHtml(photoUrl(p.key, p.value.blob))}" alt="" class="w-full rounded-xl aspect-[3/4] object-cover"><figcaption class="text-xs text-gray-400 text-center mt-1">${escapeHtml(fmtDay(p.value.d))}</figcaption></figure>`).join('')}
            </div>
            <p class="text-sm text-gray-300 text-center mt-3">${days > 0 ? `${days} giorni di lavoro 💪` : 'Stesso giorno'}</p>
            <button type="button" class="pc-back mt-4 w-full px-4 py-3 rounded-xl border border-gray-700 text-gray-200 text-sm font-bold">Indietro</button>`);
        body.querySelector('.pc-back').onclick = openProgress;
    }

    // --- INVITA UN AMICO ---
    // Condivide solo l'indirizzo dell'app: nessun dato personale.
    function appUrl() { return `${location.origin}${location.pathname}`; }
    function openInvite() {
        const url = appUrl();
        const message = `Mi alleno con GymApp: schede su misura, timer, menù della settimana e progressi. È gratis, senza pubblicità e senza registrazione. Installala da qui: ${url}`;
        const hasScheda = sectionsData.length > 0;
        const body = openSheet('Invita un amico', `
            <p class="text-sm text-gray-300 text-center mb-4">Fai inquadrare questo codice al tuo compagno di allenamento: si apre GymApp e può installarla subito.</p>
            <div class="inv-qr bg-white rounded-2xl p-3 mx-auto qr-box" role="img" aria-label="Codice QR per aprire GymApp"></div>
            <p class="text-center mt-3"><span class="inline-block bg-gym-dark border border-gray-700 rounded-xl px-3 py-2 text-sm font-bold text-gym-goldLight break-all">${escapeHtml(url.replace(/^https?:\/\//, ''))}</span></p>
            <div class="grid grid-cols-2 gap-2 mt-5">
                <a class="inv-wa col-span-2 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-gym-gold text-black text-sm font-bold" target="_blank" rel="noopener"><i class="fas fa-comment-dots"></i> Invia su WhatsApp</a>
                <button type="button" class="inv-share px-3 py-3 rounded-xl border border-gym-gold text-gym-gold text-sm font-bold"><i class="fas fa-share-nodes mr-1"></i> Condividi</button>
                <button type="button" class="inv-copy px-3 py-3 rounded-xl border border-gray-700 text-gray-200 text-sm font-bold"><i class="fas fa-copy mr-1"></i> Copia link</button>
            </div>
            ${hasScheda ? '<button type="button" class="inv-scheda mt-3 w-full px-4 py-3 rounded-xl border border-gray-700 text-gray-200 text-sm font-bold"><i class="fas fa-dumbbell mr-1"></i> Condividi anche la tua scheda</button>' : ''}
            <p class="text-[11px] text-gray-500 text-center mt-4"><i class="fas fa-lock mr-1"></i>Condividi solo il link dell'app: i tuoi dati restano sul tuo telefono. Su iPhone va aperta con Safari.</p>`);
        try {
            const qr = qrcode(0, 'M');
            qr.addData(url, 'Byte');
            qr.make();
            body.querySelector('.inv-qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
            const svg = body.querySelector('.inv-qr svg');
            if (svg) { svg.setAttribute('width', '100%'); svg.setAttribute('height', '100%'); svg.setAttribute('shape-rendering', 'crispEdges'); }
        } catch (e) { const q = body.querySelector('.inv-qr'); if (q) q.remove(); }
        body.querySelector('.inv-wa').href = `https://wa.me/?text=${encodeURIComponent(message)}`;
        body.querySelector('.inv-share').onclick = async () => {
            try {
                if (navigator.share) { await navigator.share({ title: 'GymApp', text: message.replace(url, '').trim(), url }); return; }
                await navigator.clipboard.writeText(message);
                showToast('Messaggio copiato: incollalo dove vuoi');
            } catch (e) { if (!(e && e.name === 'AbortError')) showToast('Non riesco a condividere'); }
        };
        body.querySelector('.inv-copy').onclick = async () => {
            try { await navigator.clipboard.writeText(url); showToast('Link copiato'); }
            catch (e) { showToast('Non riesco a copiare: tieni premuto sul link'); }
        };
        const sc = body.querySelector('.inv-scheda');
        if (sc) sc.onclick = () => openShare();
    }

    // --- NOVITÀ DELLE VERSIONI ---
    function compareVersions(a, b) {
        const pa = String(a).split('.').map(n => parseInt(n, 10) || 0), pb = String(b).split('.').map(n => parseInt(n, 10) || 0);
        for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0); }
        return 0;
    }
    function openNews(since) {
        const log = Array.isArray(self.APP_CHANGELOG) ? self.APP_CHANGELOG : [];
        const list = since ? log.filter(c => compareVersions(c.v, since) > 0) : log;
        if (!list.length) { if (since) showToast(`GymApp aggiornata alla versione ${APP_VERSION}`); return; }
        openSheet(since ? `Novità della versione ${APP_VERSION} 🎁` : 'Novità di GymApp', `
            ${since ? `<p class="text-sm text-gray-400 mb-4">Hai aggiornato GymApp dalla versione ${escapeHtml(since)}. Ecco cosa c'è di nuovo:</p>` : ''}
            <div class="space-y-4">${list.map((c, idx) => `
                <div class="bg-gym-dark border ${idx === 0 ? 'border-gym-gold' : 'border-gray-800'} rounded-xl p-4">
                    <p class="text-sm font-bold ${idx === 0 ? 'text-gym-gold' : 'text-white'} mb-2">Versione ${escapeHtml(c.v)}${c.v === APP_VERSION ? ' · la tua' : ''}</p>
                    <ul class="space-y-1.5">${c.items.map(t => `<li class="text-sm text-gray-300 flex gap-2"><i class="fas fa-check text-gym-gold mt-1"></i><span>${escapeHtml(t)}</span></li>`).join('')}</ul>
                </div>`).join('')}</div>
            <button type="button" class="sheet-close mt-5 w-full px-6 py-3 bg-gym-gold text-black rounded-full font-bold">${since ? 'Ok, iniziamo' : 'Chiudi'}</button>`);
        sheetBody.querySelector('.sheet-close').onclick = closeSheet;
    }

    // --- PRIVACY E CANCELLAZIONE DEI DATI ---
    function openPrivacy() {
        const body = openSheet('Privacy e dati', `
            <div class="space-y-4 text-sm text-gray-300 leading-relaxed">
                <div><p class="font-bold text-white mb-1"><i class="fas fa-mobile-screen text-gym-gold mr-1"></i> I tuoi dati restano sul tuo telefono</p>
                <p>Schede, pesi, allenamenti, peso corporeo, misure, età, allergie, menù, integratori, foto dei progressi e video sono salvati solo nella memoria di questo browser. GymApp non ha account, server o database: nessuno (nemmeno chi ha creato l'app) può vederli.</p></div>
                <div><p class="font-bold text-white mb-1"><i class="fas fa-eye-slash text-gym-gold mr-1"></i> Niente pubblicità né tracciamento</p>
                <p>Nessun cookie di profilazione, nessuna statistica, nessun servizio di terze parti caricato in automatico. Caratteri, icone e librerie sono dentro l'app.</p></div>
                <div><p class="font-bold text-white mb-1"><i class="fas fa-arrow-up-right-from-square text-gym-gold mr-1"></i> Quando esci dall'app</p>
                <p>Solo se lo tocchi tu: i video e la ricerca su <b>YouTube</b> e i pulsanti <b>PayPal</b> e <b>Revolut</b> aprono quei servizi, che hanno le loro regole sulla privacy. L'app non invia loro i tuoi dati.</p></div>
                <div><p class="font-bold text-white mb-1"><i class="fas fa-server text-gym-gold mr-1"></i> Dove è pubblicata</p>
                <p>L'app è ospitata su GitHub Pages: come ogni sito, GitHub registra dati tecnici delle visite (ad esempio l'indirizzo IP) per sicurezza e funzionamento. I dati che inserisci nell'app non passano da lì.</p></div>
                <div><p class="font-bold text-white mb-1"><i class="fas fa-share-nodes text-gym-gold mr-1"></i> Condivisione della scheda</p>
                <p>Quando condividi la scheda invii solo gli esercizi (serie, ripetizioni, recuperi, note). Nel link la scheda viaggia nella parte dopo il simbolo #, che i browser non inviano al sito.</p></div>
                <div><p class="font-bold text-white mb-1"><i class="fas fa-shield-halved text-gym-gold mr-1"></i> Backup</p>
                <p>Il file di backup contiene i tuoi dati: proteggilo con una password e non condividerlo con sconosciuti. Ripristina solo backup fatti da te.</p></div>
                <div><p class="font-bold text-white mb-1"><i class="fas fa-user-doctor text-gym-gold mr-1"></i> Salute</p>
                <p>Schede, menù e avvisi sugli integratori sono indicazioni generali, non mediche.</p></div>
            </div>
            <div class="mt-6 rounded-xl border border-red-500 border-opacity-50 p-4">
                <p class="text-sm font-bold text-red-400 mb-1"><i class="fas fa-trash mr-1"></i> Cancella tutti i miei dati</p>
                <p class="text-xs text-gray-400 mb-3">Elimina da questo telefono schede, storico, menù, integratori, foto e video. Non si può annullare: se vuoi conservarli, salva prima un backup dalla pagina Progressi.</p>
                <button type="button" class="pv-delete w-full px-4 py-3 rounded-xl bg-red-500 bg-opacity-20 border border-red-500 text-red-300 text-sm font-bold">Cancella tutto</button>
            </div>`);
        body.querySelector('.pv-delete').onclick = deleteAllData;
    }

    async function deleteAllData() {
        if (!confirm('Cancello DAVVERO tutti i tuoi dati di GymApp da questo telefono? Non si può annullare.')) return;
        try {
            Object.keys(localStorage).filter(k => k.startsWith('gym_')).forEach(k => localStorage.removeItem(k));
            objectUrls.forEach(u => URL.revokeObjectURL(u));
            await new Promise(resolve => {
                try {
                    const req = indexedDB.deleteDatabase('gymai-media');
                    req.onsuccess = req.onerror = req.onblocked = () => resolve();
                } catch (e) { resolve(); }
            });
            if (window.caches) { const keys = await caches.keys(); await Promise.all(keys.map(k => caches.delete(k))); }
            if (navigator.serviceWorker) { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map(r => r.unregister())); }
        } catch (e) { console.warn(e); }
        localStorage.setItem('gym_onboarded', '1');
        location.reload();
    }

    // --- GUIDA INIZIALE ---
    const GUIDE = [
        ['🏋️', 'Benvenuto in GymApp', 'Carica la scheda della tua palestra (PDF o testo) oppure tocca <b>Crea la mia scheda</b>: rispondi a poche domande e la preparo io per 4 settimane.'],
        ['✅', 'Durante l\'allenamento', 'Tocca i <b>cerchietti</b> quando finisci una serie: parte il timer di recupero. Scrivi il <b>peso</b> usato: l\'app ricorda l\'ultima volta e i tuoi record 🏆. Per circuiti e plank c\'è il <b>timer a intervalli</b> <i class="fas fa-stopwatch text-gym-gold"></i>.'],
        ['🎞️', 'Come si fa l\'esercizio', 'Tocca la <b>foto</b> dell\'esercizio per vedere l\'esecuzione, cercarlo su YouTube o aggiungere il <b>tuo video</b>.'],
        ['🥗', 'Alimentazione', 'Con <i class="fas fa-utensils text-gym-gold"></i> in alto crei il <b>menù della settimana</b>: in automatico o con quello che hai in frigo e in dispensa, rispettando dieta e allergie, con la <b>lista della spesa</b>. Se usi <b>integratori</b> (proteine, creatina, vitamine...) aggiungili: il menù ricalcola le porzioni.'],
        ['📈', 'Progressi e backup', 'A fine seduta tocca <b>Termina allenamento</b>. Con <i class="fas fa-chart-simple text-gym-gold"></i> in alto trovi calendario, record, peso, <b>misure e foto</b> e il <b>backup</b>. Con <i class="fas fa-share-nodes text-gym-gold"></i> condividi la scheda con un amico.']
    ];
    function openGuide(i) {
        const [icon, title, text] = GUIDE[i];
        const last = i === GUIDE.length - 1;
        openSheet('Come funziona', `
            <div class="text-center py-2">
                <div class="text-5xl mb-4" aria-hidden="true">${icon}</div>
                <h4 class="text-xl font-serif text-gym-gold mb-3">${title}</h4>
                <p class="text-sm text-gray-300 leading-relaxed">${text}</p>
                <div class="flex justify-center gap-2 mt-5" aria-hidden="true">${GUIDE.map((_, k) => `<span class="w-2 h-2 rounded-full ${k === i ? 'bg-gym-gold' : 'bg-gray-700'}"></span>`).join('')}</div>
            </div>
            <div class="flex gap-2 mt-6">
                <button type="button" class="g-skip flex-1 px-4 py-3 rounded-full border border-gray-700 text-gray-400 font-bold">${last ? 'Chiudi' : 'Salta'}</button>
                <button type="button" class="g-next flex-1 px-4 py-3 rounded-full bg-gym-gold text-black font-bold">${last ? 'Inizia' : 'Avanti'}</button>
            </div>`, () => localStorage.setItem(ONBOARD_KEY, '1'));
        sheetBody.querySelector('.g-skip').onclick = closeSheet;
        sheetBody.querySelector('.g-next').onclick = () => (last ? closeSheet() : openGuide(i + 1));
    }

    $('progressBtn').onclick = () => { closeSidebar(); openProgress(); };
    $('shareBtn').onclick = () => { closeSidebar(); openShare(); };
    $('intervalBtn').onclick = () => openIntervalSetup();
    $('generateBtn').onclick = () => openGenerator();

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
        // Chiede la versione al nuovo service worker in attesa
        const askVersion = worker => new Promise(resolve => {
            try {
                const ch = new MessageChannel();
                ch.port1.onmessage = e => resolve(e.data || {});
                worker.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
                setTimeout(() => resolve({}), 1500);
            } catch (e) { resolve({}); }
        });

        const offerUpdate = async worker => {
            const info = await askVersion(worker);
            const v = typeof info.version === 'string' ? info.version.replace(/[<>]/g, '') : '';
            updateText.textContent = v
                ? `È disponibile la versione ${v} (hai la ${APP_VERSION}). Novità:`
                : 'È uscita una nuova versione di GymApp.';
            const news = $('updateNews');
            const items = Array.isArray(info.news) ? info.news.filter(x => typeof x === 'string').slice(0, 4) : [];
            news.innerHTML = '';
            items.forEach(t => {
                const li = document.createElement('li');
                li.className = 'flex gap-2';
                const ic = document.createElement('i'); ic.className = 'fas fa-check text-gym-gold mt-0.5';
                const sp = document.createElement('span'); sp.textContent = t;
                li.append(ic, sp);
                news.appendChild(li);
            });
            news.classList.toggle('hidden', !items.length);
            if (!items.length && v) updateText.textContent = `È disponibile la versione ${v} (hai la ${APP_VERSION}).`;
            show(updateBanner);
            updateBtn.onclick = () => {
                updateBtn.disabled = true;
                updateBtn.textContent = '...';
                worker.postMessage({ type: 'SKIP_WAITING' });
            };
            updateLaterBtn.onclick = () => hide(updateBanner);
        };

        window.addEventListener('load', () => {
            navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
                if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
                reg.addEventListener('updatefound', () => {
                    const nw = reg.installing;
                    if (!nw) return;
                    nw.addEventListener('statechange', () => {
                        if (nw.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(nw);
                    });
                });
                // Controlla se è uscita una nuova versione: ogni ora e quando si riapre l'app
                const check = () => { if (navigator.onLine) reg.update().catch(() => {}); };
                setInterval(check, 60 * 60 * 1000);
                document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
                window.addEventListener('online', check);
            }).catch(err => console.warn('Service worker non registrato:', err));
        });
    }

    // --- VERSIONE E COPYRIGHT ---
    const APP_VERSION = self.APP_VERSION || '';
    const yearNow = String(new Date().getFullYear());
    const startYear = self.APP_COPYRIGHT_YEAR || yearNow;
    const years = startYear < yearNow ? `${startYear}–${yearNow}` : startYear;
    document.querySelectorAll('.app-credits').forEach(el => {
        el.innerHTML = `<p>© ${escapeHtml(years)} ${escapeHtml(self.APP_COPYRIGHT_OWNER || 'GymApp')}. Tutti i diritti riservati.</p>`
            + (APP_VERSION ? `<p class="mt-1">Versione ${escapeHtml(APP_VERSION)}</p>` : '')
            + `<p class="mt-1"><button type="button" class="news-open underline text-gray-600 hover:text-gym-gold">Novità</button> · <button type="button" class="privacy-open underline text-gray-600 hover:text-gym-gold">Privacy</button> · <button type="button" class="repair-open underline text-gray-600 hover:text-gym-gold">Problemi? Ripara l'app</button></p>`
            + `<button type="button" class="invite-open mt-3 mr-2 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-gym-gold text-black font-bold text-xs hover:shadow-gold transition"><i class="fas fa-user-plus"></i> Invita un amico</button>`
            + `<button type="button" class="support-open mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-full border border-gym-gold border-opacity-50 text-gym-gold font-bold text-xs hover:bg-gym-gold hover:text-black transition"><span aria-hidden="true">☕</span> Offrimi un caffè o una pizza <span aria-hidden="true">🍕</span></button>`;
    });

    // --- OFFRIMI UN CAFFÈ O UNA PIZZA ---
    const SUPPORT = self.APP_SUPPORT || {};
    const paypalUrl = amount => `https://paypal.me/${encodeURIComponent(SUPPORT.paypal || '')}${amount ? `/${amount}EUR` : ''}`;
    const euro = n => `${String(n).replace('.', ',')} €`;
    if (SUPPORT.paypal) {
        $('supportCoffee').href = paypalUrl(SUPPORT.coffeeEUR);
        $('supportPizza').href = paypalUrl(SUPPORT.pizzaEUR);
        $('supportPaypal').href = paypalUrl();
        $('supportCoffeeAmount').textContent = euro(SUPPORT.coffeeEUR);
        $('supportPizzaAmount').textContent = euro(SUPPORT.pizzaEUR);
    } else {
        ['supportCoffee', 'supportPizza', 'supportPaypal'].forEach(id => $(id).classList.add('hidden'));
    }
    if (SUPPORT.revolut) $('supportRevolut').href = `https://revolut.me/${encodeURIComponent(SUPPORT.revolut)}`;
    else $('supportRevolut').classList.add('hidden');

    document.addEventListener('click', e => {
        if (e.target.closest('.support-open')) { closeSidebar(); show(supportModal); }
        if (e.target.closest('.invite-open')) { closeSidebar(); openInvite(); }
        if (e.target.closest('.privacy-open')) { closeSidebar(); openPrivacy(); }
        if (e.target.closest('.news-open')) { closeSidebar(); openNews(null); }
        if (e.target.closest('.repair-open') && window.__gymRepair) {
            if (confirm("Ripristino la memoria offline dell'app. Schede, progressi e i tuoi video restano salvati. Continuo?")) window.__gymRepair();
        }
    });
    closeSupportBtn.onclick = () => hide(supportModal);
    supportModal.addEventListener('click', e => { if (e.target === supportModal) hide(supportModal); });

    // Dopo un aggiornamento: avvisa che la nuova versione è installata
    try {
        const lastSeen = localStorage.getItem('gym_last_version');
        if (APP_VERSION && lastSeen && lastSeen !== APP_VERSION) {
            // Dopo l'aggiornamento: riepilogo di tutte le novità dalla versione che avevi
            setTimeout(() => { if (sheetModal.classList.contains('hidden')) openNews(lastSeen); else showToast(`GymApp aggiornata alla versione ${APP_VERSION}`); }, 700);
        }
        if (APP_VERSION) localStorage.setItem('gym_last_version', APP_VERSION);
    } catch (e) { /* ignora */ }

    function showToast(text) {
        const t = document.createElement('div');
        document.querySelectorAll('.app-toast').forEach(o => o.remove());
        t.className = 'app-toast fixed left-1/2 -translate-x-1/2 transform z-50 w-max text-center px-5 py-3 rounded-2xl bg-gym-gold text-black text-sm font-bold shadow-gold fade-in';
        t.style.maxWidth = 'calc(100vw - 2rem)';
        const timerUp = !restTimerBar.classList.contains('hidden');
        t.style.bottom = `calc(${timerUp ? '6rem' : '1.5rem'} + env(safe-area-inset-bottom))`;
        t.setAttribute('role', 'status');
        t.innerHTML = `<i class="fas fa-circle-check mr-2"></i>${escapeHtml(text)}`;
        document.body.appendChild(t);
        setTimeout(() => t.remove(), 4000);
    }

    // --- AVVIO: carica i tuoi media e riapre direttamente l'ultima scheda ---
    (async () => {
        try { customMedia = await MediaStore.loadAll(); } catch (e) { console.warn('Media personali non disponibili:', e); }
        const saved = loadSectionsFromStorage();
        if (saved) {
            loadSavedBtn.classList.remove('hidden');
            setsProgress = loadProgress();
            const pos = loadJSON(STORAGE_KEYS.position, { s: 0, d: 0 }) || {};
            // Piano generato: avanza da solo alla settimana in corso
            const plan = loadJSON(PLAN_KEY, null);
            if (plan) {
                const w = Math.min(3, planWeekIndex(plan));
                if (w > (pos.s | 0)) { pos.s = w; pos.d = 0; }
            }
            renderSections(saved, pos.s, pos.d);
        }
        window.addEventListener('hashchange', () => { if (location.hash.startsWith('#scheda=')) checkSharedLink(); });
        if (location.hash.startsWith('#scheda=')) { localStorage.setItem(ONBOARD_KEY, '1'); setTimeout(checkSharedLink, 400); }
        else if (!localStorage.getItem(ONBOARD_KEY)) setTimeout(() => openGuide(0), 500);
    })();

    // Avvio completato: il "paracadute" in index.html non serve
    window.__gymReady = true;
    const repairBox = document.getElementById('repairBox');
    if (repairBox) repairBox.remove();

    // Esposto per i test
    window.__gym = { parseWorkoutTextLocally, parseExerciseLine, parseRestToSeconds, libraryFor };
})();
