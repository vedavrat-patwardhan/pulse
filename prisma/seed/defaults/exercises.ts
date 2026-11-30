/**
 * App-default exercise library (reference data, user_id NULL). Upserted by `slug`; idempotent.
 * Instructions are short, original cues. No breath-retention practices are included.
 */
import type { PrismaClient } from "../../../src/generated/prisma/client";

type Kind = "strength" | "cardio" | "asana" | "mobility" | "stretch" | "breathwork";
type Load = "weight" | "bodyweight" | "assisted" | "time" | "distance";

type Def = {
  slug: string;
  name: string;
  kind: Kind;
  load: Load;
  p: string[];
  s?: string[];
  eq?: string;
  uni?: boolean;
  rest?: number;
  ins: string;
  caut?: string;
};

const FEET = "Wear supportive footwear or your insoles for standing work.";
const KNEE = "Keep your knees tracking over your toes; don't let them cave inward.";
const BREATH = "Breathe steadily throughout; don't hold your breath.";
const BACK = "Keep your spine long and neutral; stop if you feel sharp back pain.";

const STRENGTH: Def[] = [
  { slug: "goblet-squat", name: "Goblet squat", kind: "strength", load: "weight", p: ["quads", "glutes"], s: ["core"], eq: "Dumbbell", rest: 90, ins: "Hold one dumbbell at your chest. Sit down between your hips with an upright torso, then drive up through the whole foot.", caut: `${FEET} ${KNEE}` },
  { slug: "bodyweight-squat", name: "Bodyweight squat", kind: "strength", load: "bodyweight", p: ["quads", "glutes"], eq: "None", rest: 60, ins: "Stand shoulder-width apart, sit back and down to a comfortable depth, then stand tall.", caut: `${FEET} ${KNEE}` },
  { slug: "db-romanian-deadlift", name: "Dumbbell Romanian deadlift", kind: "strength", load: "weight", p: ["hamstrings", "glutes"], s: ["lower back"], eq: "Dumbbells", rest: 90, ins: "Soften your knees and push your hips back, sliding the weights down your thighs. Stand up by squeezing the glutes.", caut: `${BACK} ${FEET}` },
  { slug: "hip-thrust", name: "Hip thrust", kind: "strength", load: "weight", p: ["glutes"], s: ["hamstrings"], eq: "Bench, dumbbell or barbell", rest: 90, ins: "Rest your upper back on a bench with the weight over your hips. Drive your hips up until your torso is level, pause, then lower with control." },
  { slug: "glute-bridge", name: "Glute bridge", kind: "strength", load: "bodyweight", p: ["glutes"], s: ["hamstrings"], eq: "Mat", rest: 60, ins: "Lie on your back with knees bent. Press through your heels to lift your hips, squeeze at the top, then lower slowly." },
  { slug: "split-squat", name: "Split squat", kind: "strength", load: "weight", uni: true, p: ["quads", "glutes"], s: ["adductors"], eq: "Dumbbells", rest: 90, ins: "Stand in a long stance and lower your back knee straight down. Keep your front foot flat and push back up.", caut: `${FEET} ${KNEE}` },
  { slug: "reverse-lunge", name: "Reverse lunge", kind: "strength", load: "weight", uni: true, p: ["quads", "glutes"], eq: "Dumbbells", rest: 90, ins: "Step one foot back and lower until both knees bend about 90 degrees, then push through the front foot to return.", caut: `${FEET} ${KNEE}` },
  { slug: "step-up-low", name: "Step-up (low box)", kind: "strength", load: "weight", uni: true, p: ["quads", "glutes"], eq: "Low box, dumbbells", rest: 75, ins: "Place your whole foot on a low box and stand up using that leg, without pushing off the back foot. Lower slowly.", caut: `Use a low box and supportive footwear. ${KNEE}` },
  { slug: "leg-press", name: "Leg press", kind: "strength", load: "weight", p: ["quads", "glutes"], s: ["hamstrings"], eq: "Machine", rest: 120, ins: "Set your feet shoulder-width on the plate. Lower until your knees are at about 90 degrees, then press without locking out hard.", caut: `${KNEE} ${BREATH}` },
  { slug: "lying-leg-curl", name: "Lying leg curl", kind: "strength", load: "weight", p: ["hamstrings"], eq: "Machine", rest: 75, ins: "Lie face down with the pad above your heels. Curl smoothly toward your glutes and lower with control." },
  { slug: "seated-calf-raise", name: "Seated calf raise", kind: "strength", load: "weight", p: ["calves"], eq: "Machine", rest: 60, ins: "Press up through the balls of your feet, pause at the top, and lower to a full stretch.", caut: "Build load gradually if you have a history of shin or calf niggles." },
  { slug: "incline-db-press", name: "Incline dumbbell press", kind: "strength", load: "weight", p: ["chest", "shoulders"], s: ["triceps"], eq: "Dumbbells, incline bench", rest: 90, ins: "Press the dumbbells up from chest height with wrists stacked over elbows. Lower slowly to a comfortable stretch.", caut: BREATH },
  { slug: "push-up-incline", name: "Incline push-up", kind: "strength", load: "bodyweight", p: ["chest"], s: ["shoulders", "triceps", "core"], eq: "Bench or bar", rest: 60, ins: "Hands on a raised surface, body in one line. Lower your chest to the edge and press away." },
  { slug: "push-up", name: "Push-up", kind: "strength", load: "bodyweight", p: ["chest"], s: ["shoulders", "triceps", "core"], eq: "None", rest: 75, ins: "Hands under shoulders, body in one straight line. Lower your chest toward the floor and press back up." },
  { slug: "db-bench-press", name: "Dumbbell bench press", kind: "strength", load: "weight", p: ["chest"], s: ["shoulders", "triceps"], eq: "Dumbbells, bench", rest: 90, ins: "Lie on a bench with the dumbbells over your chest. Lower to the sides of your chest and press back up.", caut: BREATH },
  { slug: "seated-cable-row", name: "Seated cable row", kind: "strength", load: "weight", p: ["lats", "upper back"], s: ["biceps"], eq: "Cable machine", rest: 90, ins: "Sit tall, pull the handle to your lower ribs by driving your elbows back, then return slowly without rounding forward.", caut: BACK },
  { slug: "lat-pulldown", name: "Lat pulldown", kind: "strength", load: "weight", p: ["lats"], s: ["biceps", "upper back"], eq: "Cable machine", rest: 90, ins: "Pull the bar to your upper chest by driving your elbows down. Control the bar back up." },
  { slug: "one-arm-db-row", name: "One-arm dumbbell row", kind: "strength", load: "weight", uni: true, p: ["lats", "upper back"], s: ["biceps"], eq: "Dumbbell, bench", rest: 75, ins: "Support one hand on a bench, back flat. Row the dumbbell toward your hip and lower with control.", caut: BACK },
  { slug: "db-shoulder-press", name: "Dumbbell shoulder press", kind: "strength", load: "weight", p: ["shoulders"], s: ["triceps"], eq: "Dumbbells", rest: 90, ins: "Press the dumbbells overhead from shoulder height, ribs down, then lower to ear level.", caut: `${BREATH} Avoid arching your lower back.` },
  { slug: "lateral-raise", name: "Lateral raise", kind: "strength", load: "weight", p: ["shoulders"], eq: "Dumbbells", rest: 60, ins: "With a slight elbow bend, raise the weights out to the sides to shoulder height, then lower slowly." },
  { slug: "face-pull", name: "Face pull", kind: "strength", load: "weight", p: ["rear delts", "upper back"], eq: "Cable, rope", rest: 60, ins: "Pull the rope toward your face with elbows high, squeezing your shoulder blades together." },
  { slug: "biceps-curl", name: "Biceps curl", kind: "strength", load: "weight", p: ["biceps"], eq: "Dumbbells", rest: 60, ins: "Keep your elbows by your sides. Curl up without swinging, then lower under control." },
  { slug: "triceps-pushdown", name: "Triceps pushdown", kind: "strength", load: "weight", p: ["triceps"], eq: "Cable machine", rest: 60, ins: "Elbows pinned at your sides, press the handle down until your arms are straight, then return slowly." },
  { slug: "farmer-carry", name: "Farmer carry", kind: "strength", load: "weight", p: ["forearms", "core"], s: ["upper back", "glutes"], eq: "Dumbbells", rest: 75, ins: "Hold a heavy dumbbell in each hand and walk tall with short, steady steps, shoulders level.", caut: `${FEET} ${BREATH}` },
  { slug: "plank", name: "Plank", kind: "strength", load: "time", p: ["core"], s: ["shoulders"], eq: "Mat", rest: 45, ins: "Forearms down, body in one line from head to heels. Brace your abs and breathe evenly.", caut: BREATH },
  { slug: "side-plank", name: "Side plank", kind: "strength", load: "time", uni: true, p: ["obliques"], s: ["glutes", "shoulders"], eq: "Mat", rest: 45, ins: "Lie on your side, elbow under shoulder, and lift your hips so your body forms a line. Switch sides.", caut: BREATH },
  { slug: "dead-bug", name: "Dead bug", kind: "strength", load: "bodyweight", p: ["core"], eq: "Mat", rest: 45, ins: "On your back, arms up and knees over hips. Lower the opposite arm and leg slowly while your lower back stays flat." },
  { slug: "bird-dog", name: "Bird dog", kind: "strength", load: "bodyweight", p: ["core", "glutes"], s: ["lower back"], eq: "Mat", rest: 45, ins: "On hands and knees, reach one arm and the opposite leg long without twisting your hips. Return and switch." },
  { slug: "pallof-press", name: "Pallof press", kind: "strength", load: "weight", uni: true, p: ["core"], s: ["obliques"], eq: "Cable or band", rest: 60, ins: "Stand side-on to the cable with the handle at your chest. Press it straight out and resist the pull to rotate.", caut: BREATH },
  { slug: "back-extension", name: "Back extension", kind: "strength", load: "bodyweight", p: ["lower back", "glutes"], s: ["hamstrings"], eq: "Back extension bench", rest: 60, ins: "Hinge at the hips over the pad and raise your torso to a straight line. Don't over-arch at the top.", caut: BACK },
];

const CARDIO: Def[] = [
  { slug: "easy-run", name: "Easy run", kind: "cardio", load: "distance", p: ["legs", "cardio"], eq: "Shoes", ins: "Run at a pace where you could hold a conversation. Keep your steps light and let the effort stay easy.", caut: "Wear supportive running shoes and favour softer surfaces. Back off if you notice shin, calf or arch pain." },
  { slug: "run-walk", name: "Run-walk", kind: "cardio", load: "time", p: ["legs", "cardio"], eq: "Shoes", ins: "Alternate short easy running intervals with walking breaks. The walks are part of the plan, not a failure.", caut: "Follow the prescribed intervals rather than running longer. Wear supportive shoes." },
  { slug: "treadmill-walk-incline", name: "Incline treadmill walk", kind: "cardio", load: "time", p: ["glutes", "calves", "cardio"], eq: "Treadmill", ins: "Walk briskly on a moderate incline without holding the rails, with an upright posture.", caut: FEET },
  { slug: "stationary-bike", name: "Stationary bike", kind: "cardio", load: "time", p: ["quads", "cardio"], eq: "Bike", ins: "Set the saddle so your knee stays slightly bent at the bottom. Pedal at a steady, comfortable effort.", caut: "A low-impact option when your lower legs need a break." },
  { slug: "elliptical", name: "Elliptical", kind: "cardio", load: "time", p: ["legs", "cardio"], eq: "Elliptical", ins: "Keep an upright posture, push and pull evenly through both handles and pedals at a steady effort.", caut: "A low-impact option when your lower legs need a break." },
  { slug: "brisk-walk", name: "Brisk walk", kind: "cardio", load: "time", p: ["legs", "cardio"], eq: "Shoes", ins: "Walk at a purposeful pace where you can talk but not sing, with relaxed shoulders and swinging arms.", caut: FEET },
];

const ASANA: Def[] = [
  { slug: "tadasana", name: "Mountain pose (Tadasana)", kind: "asana", load: "time", p: ["posture"], eq: "Mat", ins: "Stand tall with feet grounded and weight even across both feet. Lengthen through the crown of your head and breathe slowly." },
  { slug: "surya-namaskar-slow", name: "Sun salutation, slow (Surya Namaskar)", kind: "asana", load: "time", p: ["full body"], eq: "Mat", ins: "Flow slowly through the sequence, matching one movement to each breath. Keep the pace gentle and skip any step that feels strained.", caut: "Step back into the lunge rather than jumping. Breathe steadily; no breath holds." },
  { slug: "trikonasana", name: "Triangle pose (Trikonasana)", kind: "asana", load: "time", uni: true, p: ["hamstrings", "obliques"], s: ["hips"], eq: "Mat", ins: "Legs wide, reach forward over the front leg and place your hand on the shin, then lift the other arm. Keep the chest open.", caut: "Keep a micro-bend in the front knee." },
  { slug: "virabhadrasana-1", name: "Warrior I (Virabhadrasana I)", kind: "asana", load: "time", uni: true, p: ["quads", "hip flexors"], s: ["shoulders"], eq: "Mat", ins: "Step into a lunge with the back foot angled, square the hips forward and reach your arms up.", caut: `${KNEE} ${FEET}` },
  { slug: "virabhadrasana-2", name: "Warrior II (Virabhadrasana II)", kind: "asana", load: "time", uni: true, p: ["quads", "adductors"], s: ["shoulders"], eq: "Mat", ins: "Open into a wide stance, bend the front knee over the ankle and extend both arms level, gaze past the front hand.", caut: `${KNEE} ${FEET}` },
  { slug: "vrikshasana", name: "Tree pose (Vrikshasana)", kind: "asana", load: "time", uni: true, p: ["balance", "glutes"], s: ["core"], eq: "Mat", ins: "Balance on one foot and rest the other foot on your calf or inner thigh, never on the knee. Fix your gaze on a still point.", caut: "Stand near a wall if you need support." },
  { slug: "adho-mukha-svanasana", name: "Downward-facing dog (Adho Mukha Svanasana)", kind: "asana", load: "time", p: ["hamstrings", "calves", "shoulders"], eq: "Mat", ins: "From hands and knees, lift your hips up and back. Keep your knees soft and press the floor away.", caut: "Bend your knees as much as needed to keep your back long." },
  { slug: "bhujangasana", name: "Cobra pose (Bhujangasana)", kind: "asana", load: "time", p: ["spine extensors"], s: ["chest"], eq: "Mat", ins: "Lie face down, hands under shoulders. Lift your chest gently using your back, keeping your hips down and shoulders relaxed.", caut: "Keep the lift small and stop short of any pinching in the lower back." },
  { slug: "setu-bandhasana", name: "Bridge pose (Setu Bandhasana)", kind: "asana", load: "time", p: ["glutes", "hamstrings"], s: ["spine extensors"], eq: "Mat", ins: "Lie on your back with knees bent, press through your feet and lift your hips. Keep the knees parallel.", caut: KNEE },
  { slug: "balasana", name: "Child's pose (Balasana)", kind: "asana", load: "time", p: ["back", "hips"], eq: "Mat", ins: "Sit back on your heels, fold forward and rest your forehead down. Let your breath expand into your back.", caut: "Place a cushion under hips or knees if it feels tight." },
  { slug: "marjaryasana-bitilasana", name: "Cat-cow (Marjaryasana-Bitilasana)", kind: "asana", load: "time", p: ["spine"], eq: "Mat", ins: "On hands and knees, round your back as you exhale and gently arch as you inhale, moving slowly with your breath." },
  { slug: "supta-matsyendrasana", name: "Reclined spinal twist (Supta Matsyendrasana)", kind: "asana", load: "time", uni: true, p: ["spine", "hips"], eq: "Mat", ins: "On your back, drop both knees to one side and keep your shoulders grounded. Breathe and switch sides." },
  { slug: "paschimottanasana", name: "Seated forward fold, gentle (Paschimottanasana)", kind: "asana", load: "time", p: ["hamstrings", "back"], eq: "Mat", ins: "Sit with legs extended and fold from the hips with a long spine. Stop where you feel a mild stretch.", caut: "Bend your knees or sit on a cushion to avoid rounding sharply." },
  { slug: "baddha-konasana", name: "Bound angle pose (Baddha Konasana)", kind: "asana", load: "time", p: ["adductors", "hips"], eq: "Mat", ins: "Sit with the soles of your feet together and knees falling open. Sit tall or fold forward gently." },
  { slug: "viparita-karani", name: "Legs up the wall (Viparita Karani)", kind: "asana", load: "time", p: ["legs"], eq: "Wall", ins: "Lie on your back with your legs resting up the wall and arms relaxed. Breathe slowly and let the legs be heavy." },
  { slug: "shavasana", name: "Final rest (Shavasana)", kind: "asana", load: "time", p: ["relaxation"], eq: "Mat", ins: "Lie flat on your back, arms and legs relaxed. Let your breath settle and release effort from the body." },
];

const MOBILITY: Def[] = [
  { slug: "hip-90-90", name: "Hip 90/90", kind: "mobility", load: "time", uni: true, p: ["hips"], s: ["glutes"], eq: "Mat", ins: "Sit with both knees bent at 90 degrees, one in front and one to the side. Sit tall and gently lean toward the front shin.", caut: "Stay within a comfortable stretch; sit on a cushion if your hips are tight." },
  { slug: "thoracic-rotation", name: "Thoracic rotation (open book)", kind: "mobility", load: "bodyweight", uni: true, p: ["upper back"], s: ["chest"], eq: "Mat", ins: "Lie on your side with knees bent. Open your top arm across your body and follow it with your eyes, then return." },
  { slug: "cat-camel", name: "Cat-camel", kind: "mobility", load: "bodyweight", p: ["spine"], eq: "Mat", ins: "On hands and knees, slowly round and then arch your back, moving through a comfortable range." },
  { slug: "ankle-dorsiflexion-rocks", name: "Ankle dorsiflexion rocks", kind: "mobility", load: "bodyweight", uni: true, p: ["ankles", "calves"], eq: "Wall", ins: "In a half-kneeling position, glide your knee forward over your toes while your heel stays down. Rock gently back and forth.", caut: `${FEET} Keep the heel grounded.` },
  { slug: "calf-stretch-wall", name: "Calf stretch (wall)", kind: "stretch", load: "time", uni: true, p: ["calves"], eq: "Wall", ins: "Place your hands on a wall with one leg back and heel down, knee straight. Lean in until you feel a stretch in the calf.", caut: "Hold a gentle stretch; avoid bouncing." },
  { slug: "soleus-stretch", name: "Soleus stretch", kind: "stretch", load: "time", uni: true, p: ["calves"], eq: "Wall", ins: "As the calf stretch, but bend the back knee slightly while keeping the heel down to target the lower calf.", caut: "Hold a gentle stretch; avoid bouncing." },
  { slug: "short-foot-activation", name: "Short-foot (arch) activation", kind: "mobility", load: "time", uni: true, p: ["foot arch"], s: ["ankles"], eq: "None", ins: "With toes relaxed, draw the ball of your foot toward the heel to lift the arch slightly, without curling your toes. Hold, then release.", caut: "Support for flat feet: practise barefoot, sitting first and then standing." },
  { slug: "towel-toe-scrunch", name: "Towel toe scrunch", kind: "mobility", load: "time", uni: true, p: ["foot arch"], eq: "Towel", ins: "Seated with your foot on a towel, scrunch the towel toward you with your toes, then smooth it out and repeat." },
  { slug: "hip-flexor-stretch", name: "Hip flexor stretch", kind: "stretch", load: "time", uni: true, p: ["hip flexors"], s: ["quads"], eq: "Mat", ins: "Kneel in a half-kneeling position, tuck your pelvis slightly and shift your weight forward until you feel the front of the hip stretch.", caut: "Pad your knee. Avoid arching your lower back." },
  { slug: "hamstring-floss", name: "Hamstring floss", kind: "mobility", load: "bodyweight", uni: true, p: ["hamstrings"], eq: "Mat", ins: "Lying on your back, hold behind one thigh and gently straighten and bend the knee, moving smoothly through a comfortable range." },
  { slug: "worlds-greatest-stretch", name: "World's greatest stretch", kind: "mobility", load: "bodyweight", uni: true, p: ["hips", "upper back"], s: ["hamstrings"], eq: "Mat", ins: "Step into a deep lunge, place both hands inside the front foot, then rotate and reach one arm to the sky. Return and switch.", caut: KNEE },
  { slug: "foam-roll-calves", name: "Foam roll calves", kind: "mobility", load: "time", uni: true, p: ["calves"], eq: "Foam roller", ins: "Sit with the roller under your calf and slowly roll from ankle to knee, pausing on tender spots. Keep the pressure comfortable.", caut: "Keep the pressure moderate, and skip it over any sharp or localised shin pain." },
];

const BREATH_CAUT = "Gentle practice: breathe comfortably and never hold your breath. Stop if you feel dizzy.";
const BREATHWORK: Def[] = [
  { slug: "diaphragmatic-breathing", name: "Diaphragmatic breathing", kind: "breathwork", load: "time", p: ["diaphragm"], eq: "None", ins: "Rest a hand on your belly. Breathe in through the nose so the belly gently rises, and out slowly so it falls.", caut: BREATH_CAUT },
  { slug: "extended-exhale-breathing", name: "Extended exhale (4 in / 6 out)", kind: "breathwork", load: "time", p: ["diaphragm"], eq: "None", ins: "Inhale through the nose for about 4 seconds and exhale slowly for about 6, with no pause at the top or bottom.", caut: BREATH_CAUT },
  { slug: "nadi-shodhana", name: "Alternate nostril breathing (Nadi Shodhana), no holds", kind: "breathwork", load: "time", p: ["diaphragm"], eq: "None", ins: "Close one nostril lightly, breathe in through the other, then switch sides to breathe out. Keep the rhythm smooth with no holds.", caut: BREATH_CAUT },
  { slug: "bhramari", name: "Humming breath (Bhramari)", kind: "breathwork", load: "time", p: ["diaphragm"], eq: "None", ins: "Breathe in through the nose, then hum softly on a long, easy exhale. Feel the vibration in your face and chest.", caut: BREATH_CAUT },
  { slug: "coherent-breathing", name: "Coherent breathing (about 5.5 breaths per minute)", kind: "breathwork", load: "time", p: ["diaphragm"], eq: "None", ins: "Breathe in for about five and a half seconds and out for the same, smoothly and without effort.", caut: BREATH_CAUT },
  { slug: "box-breathing-short", name: "Box breathing, short holds (optional)", kind: "breathwork", load: "time", p: ["diaphragm"], eq: "None", ins: "Breathe in for 3 to 4 seconds, pause briefly, breathe out for 3 to 4, pause briefly. Skip the pauses whenever they feel uncomfortable.", caut: "Optional. Keep the pauses very short (3 to 4 seconds) and drop them if they feel uncomfortable." },
];

export const EXERCISE_DEFAULTS: Def[] = [...STRENGTH, ...CARDIO, ...ASANA, ...MOBILITY, ...BREATHWORK];

export async function seed(prisma: PrismaClient): Promise<string> {
  for (const d of EXERCISE_DEFAULTS) {
    const data = {
      name: d.name,
      kind: d.kind,
      primaryMuscles: d.p,
      secondaryMuscles: d.s ?? [],
      equipment: d.eq ?? null,
      loadType: d.load,
      isUnilateral: d.uni ?? false,
      defaultRestSec: d.rest ?? null,
      instructions: d.ins,
      cautions: d.caut ?? null,
    };
    await prisma.exercise.upsert({
      where: { slug: d.slug },
      create: { slug: d.slug, userId: null, ...data },
      update: data,
    });
  }
  return `exercises: ${EXERCISE_DEFAULTS.length} upserted`;
}
