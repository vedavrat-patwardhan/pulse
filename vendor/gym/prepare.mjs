// Rebuild in a clean openGym v1.4.7 checkout with its npm dependencies installed.
// Pulse modifications, 2026-12-26. AGPL-3.0-or-later. No Gym visual content is used.
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const repo = process.cwd()
const files = import.meta.dirname
const frontend = join(repo, 'frontend')
process.chdir(frontend)
function patch(path, from, to) {
  const original = readFileSync(path, 'utf8')
  const updated = original.replace(from, to)
  if (updated === original) throw new Error('Patch did not apply to ' + path)
  writeFileSync(path, updated)
}
copyFileSync(join(files,'entry.js'), 'src/entry.js')
copyFileSync(join(files,'bridge.jsx'), 'src/bridge.jsx')
patch('index.html', /<script>[\s\S]*?<\/script>/, '')
patch('index.html', /<link rel="manifest"[^>]+>/, '')
patch('index.html', /icon-180.png/g, '/apple-touch-icon.png')
patch('index.html', '/src/main.jsx', '/src/entry.js')
patch('index.html', '<title>openGym', '<title>Pulse · Gym powered by openGym')
patch('src/main.jsx', /\/\/ Not in the mobile build: [\s\S]+$/, '')
patch('src/main.jsx', 'startMediaSync(useStore)', '')
patch('src/main.jsx', 'const render =', "import {setUnavailableModules} from './lib/modules.js'\nsetUnavailableModules(['coach','integrations','watch','health','community'])\nconst render =")
patch('src/App.jsx', /    startWatchRelay\(.*\n/, '')
patch('src/App.jsx', /<div id="app">(?=\s+<Page key=)/, '<div id="app"><PulseLinks />')
patch('src/App.jsx', 'import { HashRouter', "import { PulseLinks } from './bridge.jsx'\nimport { HashRouter")
patch('src/App.jsx', /^ *[^\n]*<Route path="\/(trainer|connect|assistants|admin)[^\n]+$/gm, '')
patch('src/views/Settings.jsx', "onClick={() => open('account')}", "onClick={() => location.assign('/me')}")
patch('src/views/Settings.jsx', "if (page === 'coach')", "if (page === 'account') return <Navigate to='/settings' replace />\n  if (page === 'coach')")
patch('src/views/Settings.jsx', 'pushOK: !MOBILE && pushSupported()', 'pushOK: false')
patch('src/lib/api.js', "const url = remoteBase ? remoteBase + path : appBase().replace(/\\/$/, '') + path",
  `if (path === '/api/data' && init.method === 'PUT') {
    const { withLabels } = await import('../bridge.jsx')
    init.body = withLabels(init.body)
  }
  headers['X-Gym-Owner'] = window.gymOwner
  const url = '/api/gym/' + path.slice('/api/'.length)`)
patch('src/lib/media-store-idb.js', "const DB = 'opengym-media'", "const DB = 'pulse-gym-media-' + window.gymOwner")

// Generate still and two-frame guides only from Pulse's redistributable exercise library.
// Every other exercise has a front/back target-muscle illustration and its original instructions.
const { EXDB } = await import(pathToFileURL(join(frontend,'src/lib/exercises-data.js')))
const { default: body } = await import(pathToFileURL(join(frontend,'src/lib/body-paths.js')))
const input = process.argv[2]
const index = JSON.parse(readFileSync(join(input, 'guides.json')))
const data = readFileSync(join(input, 'guides.bin'))
const aliases = {
  barbellbenchpress: 'barbellbenchpressmediumgrip', barbellbacksquat:'barbellsquat',
  barbellbentoverrow:'bentoverbarbellrow', pushup:'pushups', pullup:'pullups',
  chinup:'chinup', bodyweightsquat:'bodyweightsquat', dumbbellbicepscurl:'dumbbellbicepcurl',
  cablelatpulldownfullrangeofmotion:'fullrangeofmotionlatpulldown', leverlyinglegcurl:'lyinglegcurls',
  barbellromaniandeadlift:'romaniandeadlift', barbellinclinebenchpress:'barbellinclinebenchpressmediumgrip',
  leverlegextension:'legextensions', cabletricepspushdownvbar:'tricepspushdownvbarattachment',
  sled45legpress:'legpress', leverstandingcalfraise:'standingcalfraises', dumbbellgobletsquat:'gobletsquat',
  dumbbellhammercurl:'hammercurls', dumbbellfly:'dumbbellflyes', dumbbelllunge:'dumbbelllunges',
  dumbbellinclinebenchpress:'inclinedumbbellpress', dumbbellinclinefly:'inclinedumbbellflyes',
  dumbbellinclinebicepscurl:'inclinedumbbellcurl', cabletricepspushdown:'tricepspushdown',
  cablewidegriplatpulldown:'widegriplatpulldown', cabletricepsropepushdown:'tricepspushdownropeattachment',
  barbellcurl:'barbellcurl', dumbbelllateralraise:'sidelateralraise',
}
const targets = { glutes:'gluteal', hamstrings:'hamstring', abdominals:'abs', core:'abs',
  'lower abs':'abs','hip flexors':'hip-flexors','rear delts':'deltoids','front delts':'deltoids',
  'side delts':'deltoids','upper chest':'chest','inner thighs':'adductors',groin:'adductors',
  'lower back':'lower-back',lats:'upper-back','upper back':'upper-back',rhomboids:'upper-back',
  'latissimus dorsi':'upper-back',traps:'trapezius', 'rotator cuff':'deltoids',soleus:'calves',
  'wrist extensors':'forearm','wrist flexors':'forearm',forearms:'forearm',wrists:'forearm',
  'grip muscles':'forearm',brachialis:'biceps','ankle stabilizers':'ankles',shins:'tibialis',
  sternocleidomastoid:'neck' }
const dir = 'public/guides'
mkdirSync(dir, { recursive:true })
const lookup = {}
let animated = 0
for (const ex of EXDB) {
  const name = ex.n.toLowerCase().replace(/[^a-z0-9]/g,'')
  const frames = index[name] || index[aliases[name]]
  if (Array.isArray(frames) && frames.length >= 2) {
    const still = dir+'/'+ex.id+'.webp'
    const tmp = 'second.webp'
    for (const [i,file] of [still,tmp].entries()) {
      const [start,len] = frames[i]
      writeFileSync(file,data.subarray(start,start+len))
    }
    execFileSync('webpmux',['-frame',still,'+1100','-frame',tmp,'+1100','-loop','0','-o',dir+'/'+ex.id+'-loop.webp'],{stdio:'pipe'})
    animated++
    lookup[ex.id] = ex.id+'.webp'
  } else {
    const target = targets[ex.mg] || ex.mg || 'general'
    const file = target.replace(/[^a-z-]/g,'')+'.svg'
    const figures = [body.male.front, body.male.back].map(({vb,p},i) =>
      '<svg x="'+(i*120)+'" width="120" height="190" viewBox="'+vb+'">'+
      Object.entries(p).map(([part,paths])=>'<path fill="'+(part===target?'#dc5320':'#a6b3c1')+'" d="'+paths.join(' ')+'"/>').join('')+'</svg>')
    writeFileSync(dir+'/'+file, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 190">'+figures.join('')+'</svg>')
    lookup[ex.id]=file
  }
}
console.log({ exercises:EXDB.length, animated })
writeFileSync('src/lib/pulse-guides.json', JSON.stringify(lookup))
patch('src/lib/exercises.ts', /export const imgSrc = .*\n.*\nexport const gifSrc = .*/, `import guides from './pulse-guides.json'
function pulseGuide(ex: Exercise, loop = false) {
  const file = (guides as Record<string,string>)[ex.id] || 'general.svg'
  return 'guides/' + (loop ? file.replace('.webp','-loop.webp') : file)
}
export const imgSrc = (ex: Exercise) => pulseGuide(ex)
export const gifSrc = (ex: Exercise) => pulseGuide(ex, true)`)
patch('src/views/Workout.jsx', 'if (!useStore.getState().user || editing || useStore.getState().tourSandbox) return',
  'if (window.gymOwner || !useStore.getState().user || editing || useStore.getState().tourSandbox) return')
patch('src/store/useUI.js', /const (pushRestTimer|cancelPushRestTimer) = .*$/gm, 'const $1 = () => {}')
patch('src/lib/push.js', 'export async function syncPushSubscription() {', 'export async function syncPushSubscription() { if(window.gymOwner) return')
patch('src/views/Library.jsx', /<div className="sub lib-count">\{ownCount[\s\S]+?<\/div>/,
  '<div className="sub lib-count">{exCount(EXDB.length + ownCount)} · '+animated+' two-frame guides</div>')
patch('src/components/Media.jsx', 'if (anim.still) return', "if (anim.still || gif.endsWith('.svg')) return")
patch('src/components/Media.jsx', '!mini && !failed && !anim.still && (', "!mini && !failed && !anim.still && !gif.endsWith('.svg') && (")
patch('src/views/Settings.jsx', /\{\/\* Attribution the media licence[\s\S]+?NOTICE.md<\/span><\/a>.*\n/,
  '<a href="./source.html">Pulse edition · Source and media credits</a>\n')
patch('src/lib/push.js', /export const pushSupported = .*$/m, 'export const pushSupported = () => false')
patch('src/lib/modules.js', 'Streaks, the Coach, themes, the lot.', 'Streaks, challenges, themes and more.')
patch('src/lib/modules.js', 'Plus weigh-ins, measurements, photos and your health apps.', 'Plus weigh-ins, measurements and photos.')
patch('src/store/useStore.js', 'const a = from?.active || null', `const a = from?.active || null
    if (a && !a.editingWorkoutId && to?.workouts?.some(w=>w.id===a.id)) return null`)
