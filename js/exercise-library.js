/* Libreria immagini esercizi.
   Immagini: Free Exercise DB (https://github.com/yuhonas/free-exercise-db), pubblico dominio (Unlicense).
   Ogni regola collega i nomi italiani più comuni a un esercizio dell'archivio.
   Le regole vengono provate in ordine: le più specifiche stanno in alto. */
(function () {
    'use strict';

    const MUSCLES_IT = {
        abdominals: 'addominali', abductors: 'abduttori', adductors: 'adduttori', biceps: 'bicipiti', calves: 'polpacci',
        chest: 'petto', forearms: 'avambracci', glutes: 'glutei', hamstrings: 'femorali', lats: 'dorsali',
        'lower back': 'lombari', 'middle back': 'dorso', neck: 'collo', quadriceps: 'quadricipiti',
        shoulders: 'spalle', traps: 'trapezi', triceps: 'tricipiti'
    };

    // [condizione, id]: la condizione è una regex o un array di regex che devono valere tutte
    const RULES = [
        // Polpacci
        [[/\b(calf|culf|polpacc)/, /leg ?press|pressa/], 'Calf_Press_On_The_Leg_Press_Machine'],
        [[/\b(calf|culf|polpacc)/, /multipower|smith/], 'Smith_Machine_Calf_Raise'],
        [[/\b(calf|culf|polpacc)/, /manubri/], 'Standing_Dumbbell_Calf_Raise'],
        [[/\b(calf|culf|polpacc)/, /sedut/], 'Seated_Calf_Raise'],
        [/\b(calf|culf|polpacc)/, 'Standing_Calf_Raises'],

        // Gambe
        // Corpo libero e casa - gambe
        [/squat a corpo libero|squat libero|air squat/, 'Bodyweight_Squat'],
        [/jump squat|squat con salto/, 'Freehand_Jump_Squat'],
        [/split squat|affondi bulgari/, 'Split_Squats'],
        [/affondi camminati|affondi a corpo libero|walking lunge/, 'Bodyweight_Walking_Lunge'],
        [[/step ?-?up/, /manubri/], 'Dumbbell_Step_Ups'],
        [/step ?-?up|salita sul gradino/, 'Step-up_with_Knee_Raise'],
        [/ponte glutei a una gamba|ponte a una gamba|single leg (glute )?bridge/, 'Single_Leg_Glute_Bridge'],
        [/ponte glutei|glute bridge/, 'Butt_Lift_Bridge'],
        [/glute kickback|slanci (posteriori|indietro)/, 'Glute_Kickback'],
        [/superman/, 'Superman'],
        [/leg ?press|\bpressa\b/, 'Leg_Press'],
        [/leg ?extension/, 'Leg_Extensions'],
        [[/leg ?curl/, /in piedi/], 'Standing_Leg_Curl'],
        [[/leg ?curl/, /sedut/], 'Seated_Leg_Curl'],
        [/leg ?curl/, 'Lying_Leg_Curls'],
        [[/affond|lunge/, /indietro|dietro|reverse/], 'Dumbbell_Rear_Lunge'],
        [[/affond|lunge/, /bilancier/], 'Barbell_Lunge'],
        [/affond|lunge/, 'Dumbbell_Lunges'],
        [/hack ?squat/, 'Hack_Squat'],
        [[/squat/, /multipower|smith/], 'Smith_Machine_Squat'],
        [[/squat/, /manubri/], 'Dumbbell_Squat'],
        [/goblet/, 'Goblet_Squat'],
        [/squat/, 'Barbell_Squat'],
        [[/stacc|deadlift/, /rumen|romanian|gambe tese/, /multipower|smith/], 'Smith_Machine_Stiff-Legged_Deadlift'],
        [[/stacc|deadlift/, /rumen|romanian/, /manubri/], 'Stiff-Legged_Dumbbell_Deadlift'],
        [/rumen|romanian/, 'Romanian_Deadlift'],
        [/gambe tese|stiff/, 'Stiff-Legged_Barbell_Deadlift'],
        [/stacc|deadlift/, 'Barbell_Deadlift'],
        [/addutt/, 'Thigh_Adductor'],
        [/hip thrust|ponte glute/, 'Barbell_Hip_Thrust'],
        [/hyperext|iperest/, 'Hyperextensions_Back_Extensions'],

        // Addome
        [/mountain climber|scalatore/, 'Mountain_Climbers'],
        [/plank laterale|side plank/, 'Side_Bridge'],
        [/dead bug/, 'Dead_Bug'],
        [/crunch (a )?bicicletta|bicycle/, 'Air_Bike'],
        [/crunch inverso|reverse crunch/, 'Reverse_Crunch'],
        [/leg ?raise|alzate gambe|sollevamento gambe/, 'Flat_Bench_Lying_Leg_Raise'],
        [/plank|plunk/, 'Plank'],
        [/crunch|addom/, 'Crunches'],

        // Corpo libero
        [/rematore inverso|trazioni australiane|inverted row/, 'Inverted_Row'],
        [[/trazion|chin ?-?up/, /presa inversa|supin|chin/], 'Chin-Up'],
        [/trazion|pull ?-?ups?|chin ?-?up/, 'Pullups'],
        [/dip su (sedia|panca)|dip alla panca|bench dip/, 'Bench_Dips'],
        [/\bdips?\b|parallele/, 'Parallel_Bar_Dip'],
        [[/^(piegament|push ?-?ups?|flession)/, /inclinat|mani sul rialzo|mani su/], 'Incline_Push-Up'],
        [[/^(piegament|push ?-?ups?|flession)/, /piedi rialzati|declinat/], 'Push-Ups_With_Feet_Elevated'],
        [[/^(piegament|push ?-?ups?|flession)/, /larg/], 'Push-Up_Wide'],
        [[/^(piegament|push ?-?ups?|flession)/, /verticale|handstand/], 'Handstand_Push-Ups'],
        [[/^(piegament|push ?-?ups?|flession)/, /strett|tricip|diamant/], 'Push-Ups_-_Close_Triceps_Position'],
        [/^(piegament|push ?-?ups?|flession)/, 'Pushups'],

        // Tricipiti (prima di bicipiti e panca: "French press + manubri a martello")
        [/french ?press|skull/, 'Lying_Dumbbell_Tricep_Extension'],
        [[/tricip|distension|estension/, /corda/, /alto|sopra|overhead/], 'Triceps_Overhead_Extension_with_Rope'],
        [[/tricip|distension|estension/, /dal basso verso l.alto|sopra la testa|overhead/], 'Cable_Rope_Overhead_Triceps_Extension'],
        [[/tricip|distension|estension/, /corda/], 'Triceps_Pushdown_-_Rope_Attachment'],
        [[/tricip|distension/, /kick ?back/], 'Tricep_Dumbbell_Kickback'],
        [/tricip|pushdown|push ?down/, 'Triceps_Pushdown'],

        // Bicipiti
        [/spider/, 'Spider_Curl'],
        [[/curl/, /martello|hammer/, /panca|inclinat/], 'Incline_Hammer_Curls'],
        [/martello|hammer/, 'Hammer_Curls'],
        [[/curl/, /concentrat/], 'Concentration_Curls'],
        [[/curl/, /scott|preacher/], 'Preacher_Curl'],
        [[/curl/, /panca|inclinat/], 'Incline_Dumbbell_Curl'],
        [[/curl/, /\bez\b/], 'EZ-Bar_Curl'],
        [[/curl/, /bilancier/], 'Barbell_Curl'],
        [[/curl/, /cav[oi]/], 'Standing_Biceps_Cable_Curl'],
        [[/curl/, /alternat/], 'Dumbbell_Alternate_Bicep_Curl'],
        [/curl|bicipit/, 'Dumbbell_Bicep_Curl'],

        // Dorso
        [/tirate al mento|upright row/, 'Upright_Barbell_Row'],
        [/t ?-?bar/, 'T-Bar_Row_with_Handle'],
        [[/rematore|\brow\b/, /manubrio\b|singol|un braccio/], 'One-Arm_Dumbbell_Row'],
        [[/rematore|\brow\b/, /panca/], 'Dumbbell_Incline_Row'],
        [[/rematore|\brow\b/, /manubri/], 'Bent_Over_Two-Dumbbell_Row'],
        [[/pulley|pulley basso|cable row|rematore al cavo/, /singol|un braccio/], 'Seated_One-arm_Cable_Pulley_Rows'],
        [/pulley|cable row|rematore al cavo/, 'Seated_Cable_Rows'],
        [/rematore|bent ?over row/, 'Bent_Over_Barbell_Row'],
        [/pull ?-?down|pullover/, 'Straight-Arm_Pulldown'],
        [[/lat ?machine|lat ?pull|lat\b/, /singol|un braccio/], 'One_Arm_Lat_Pulldown'],
        [[/lat ?machine|lat ?pull|lat\b/, /triangol|strett|neutra|v-?bar/], 'V-Bar_Pulldown'],
        [[/lat ?machine|lat ?pull|lat\b/, /inversa|supin/], 'Underhand_Cable_Pulldowns'],
        [/lat ?machine|lat ?pull/, 'Wide-Grip_Lat_Pulldown'],

        // Petto
        [/peck ?deck|pec ?deck|butterfly/, 'Butterfly'],
        [[/croci/, /cav[oi]|croce ai cavi/], 'Flat_Bench_Cable_Flyes'],
        [[/croci/, /\b(30|45|inclinat)/], 'Incline_Dumbbell_Flyes'],
        [/croci|flyes?\b/, 'Dumbbell_Flyes'],
        [[/multipower|smith/, /\b(75|80|90)\b|vertical|spalle|lento/], 'Smith_Machine_Overhead_Shoulder_Press'],
        [[/multipower|smith/, /\b(30|45)\b|inclinat/], 'Smith_Machine_Incline_Bench_Press'],
        [[/multipower|smith/, /panca|spint|distension/], 'Smith_Machine_Bench_Press'],

        // Spalle
        [/arnold/, 'Arnold_Dumbbell_Press'],
        [[/spint|distension|press|lento/, /\b(75|80|90)\b|in alto|sopra la testa|lento avanti|military|shoulder/], 'Dumbbell_Shoulder_Press'],
        [[/alzate laterali|laterali|lateral raise/, /sedut/], 'Seated_Side_Lateral_Raise'],
        [/alzate laterali|lateral raise/, 'Side_Lateral_Raise'],
        [/six ways/, 'Side_Laterals_to_Front_Raise'],
        [/alzate frontali|front raise/, 'Front_Dumbbell_Raise'],
        [[/deltoid|alzate|aperture/, /posterior/, /panca/], 'Bent_Over_Dumbbell_Rear_Delt_Raise_With_Head_On_Bench'],
        [/deltoid.*posterior|posterior|reverse fly|rear delt/, 'Seated_Bent-Over_Rear_Delt_Raise'],
        [/face ?pull/, 'Face_Pull'],
        [/scrollat|shrug/, 'Dumbbell_Shrug'],

        // Panca / spinte petto (dopo le spalle, così "panca 90°" resta alle spalle)
        [/manubri a terra|floor press/, 'Dumbbell_Floor_Press'],
        [[/spint|distension|panca|press/, /manubri/, /\b(30|45)\b|inclinat/], 'Incline_Dumbbell_Press'],
        [[/spint|distension|panca|press/, /manubri/], 'Dumbbell_Bench_Press'],
        [[/panca|bench/, /\b(30|45)\b|inclinat/], 'Barbell_Incline_Bench_Press_-_Medium_Grip'],
        [/panca|bench press/, 'Barbell_Bench_Press_-_Medium_Grip']
    ];

    function normalize(name) {
        return String(name || '').toLowerCase()
            .normalize('NFD').replace(/[̀-ͯ]/g, '')
            .replace(/°/g, ' ').replace(/[^a-z0-9\s'.-]/g, ' ')
            .replace(/\s+/g, ' ').trim();
    }

    function findExerciseImages(name) {
        const n = normalize(name);
        if (!n) return null;
        for (const [cond, id] of RULES) {
            const list = Array.isArray(cond) ? cond : [cond];
            if (list.every(re => re.test(n))) {
                const info = (self.EXERCISE_LIBRARY_DATA || {})[id];
                if (!info) continue; // immagine non inclusa nell'app
                return {
                    id,
                    images: [`img/ex/${id}/0.jpg`, `img/ex/${id}/1.jpg`],
                    muscles: (info.m || []).map(m => MUSCLES_IT[m] || m)
                };
            }
        }
        return null;
    }

    self.GymLibrary = { findExerciseImages, normalize, RULES };
})();
