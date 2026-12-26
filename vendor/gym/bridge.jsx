// Pulse modifications to openGym, 2026-12-26. AGPL-3.0-or-later.
import { useStore } from './store/useStore.js'
import { EXDB } from './lib/exercises-data.js'
import { useState } from 'react'

import { mergePlan } from './lib/plan-share.js'
import { sessionVolume } from './lib/history/volume.ts'
const programmes = Object.values(import.meta.glob('../../routines/opengym/*.json', {eager:true, import:'default'}))
import { effectiveRoutineIds } from './lib/history/day-plan.ts'
import { isoOf } from './lib/format.ts'
const names = new Map(EXDB.map(x => [x.id, x.n]))
export function withLabels(body) {
  const data = JSON.parse(body)
  const { workouts, routines } = data.state
  const labels = new Map()
  for (const list of [workouts, routines]) {
    for (const item of list || []) {
      for (const e of item.entries || item.ex || []) {
        if (names.has(e.id)) labels.set(e.id, names.get(e.id))
      }
    }
  }
  // Ask the same planner as Gym Home, including rotation, queue, rests and overrides.
  const schedule = {}
  const day = new Date()
  day.setHours(12,0,0,0)
  for(let n=0; n<42; n++,day.setDate(day.getDate()+1)) {
    const date = isoOf(day)
    const done = new Set(workouts.filter(w=>w.d===date).flatMap(w=>w.routineIds || [w.routineId]))
    schedule[date] = effectiveRoutineIds(data.state,date).filter(id=>!done.has(id))
  }
  return JSON.stringify({...data, labels: Object.fromEntries(labels), schedule})
}

export function PulseLinks() {
  const [leaving, setLeaving] = useState(false)
  async function leave(e) {
    if (e.ctrlKey || e.metaKey) return
    e.preventDefault()
    const target = e.currentTarget.href
    if (leaving) return
    setLeaving(true)
    try {
      await useStore.getState().pullState()
      if (useStore.getState().sync?.pending && !confirm('Changes are still on this device. Return later to finish syncing?')) return
      location.assign(target)
    } finally { setLeaving(false) }
  }
  return <nav aria-label="Pulse" style={{ display:'flex', alignItems:'center', gap:'12px', minHeight:44, padding:'6px 0', fontSize:13, flexWrap:'wrap', fontWeight:600 }}>
    <a onClick={leave} style={{color:'var(--green)'}} href="/train">{leaving ? 'Saving…' : '‹ Pulse'}</a>
    <a onClick={leave} style={{color:'inherit'}} href="/tempo">Tempo</a>
    <a onClick={leave} style={{color:'inherit'}} href="/me/wear">Watch</a>
    <ImportPulse />
    <a style={{color:'inherit',marginInlineStart:'auto'}} href="./source.html">AGPL source</a>
  </nav>
}

function ImportPulse() {
  const [choices, setChoices] = useState(null)
  const [message, setMessage] = useState('')
  const [working, setWorking] = useState(false)
  function addPlan(plan) {
    const routines = plan.sessions.map((session,i)=>({
      id:'r'+i, name:session.name, emoji:'figureStrength',
      ex:session.exercises.map(({rest, ...exercise})=>({
        ...exercise, weight:0, mode:exercise.sec?'time':'reps',
        ...(rest===0 ? {restOff:true} : {restSec:rest}),
      }))
    }))
    useStore.getState().update(s=>mergePlan(s,{routines,unit:'kg'},{schedule:false,rename:true}))
    setChoices(null)
    location.hash='/plan'
  }
  async function open() {
    setWorking(true)
    try {
      const r = await fetch('/api/gym/history', {headers:{'X-Gym-Owner':window.gymOwner},cache:'no-store'})
      if (!r.ok) throw Error()
      const seen = new Set(useStore.getState().S.workouts.map(w=>w.id))
      const list = (await r.json()).filter(w=>!seen.has(w.id))
      setChoices(list)
      setMessage(list.length ? 'Choose a session to copy into Gym. Edits to this copy stay in Gym.' : 'No new sessions with sets in the last 40 Pulse gym workouts.')
    } catch { setChoices([]); setMessage('Could not read Pulse workouts. Check your connection and try again.') }
    finally {setWorking(false)}
  }
  function add(w) {
    useStore.getState().update(s=>{
      if (s.workouts.some(x=>x.id===w.id)) return
      const byName = new Map([...names].map(([id,n])=>[n.trim().toLowerCase(),id]))
      for (const ex of s.customEx) byName.set(ex.n.trim().toLowerCase(),ex.id)
      const entries = []
      for (const row of w.entries) {
        const key = row.name.trim().toLowerCase()
        let id = byName.get(key)
        if (!id) {
          id = 'c' + crypto.randomUUID()
          s.customEx.push({id, n:row.name,custom:true,eq:'other',bp:'other',tg:'',sm:[]})
          byName.set(key,id)
        }
        if (entries.at(-1)?.id!==id) entries.push({id,sets:[]})
        entries.at(-1).sets.push(...row.sets.map(set=>({...set, w:set.w!=null && s.unit==='lb'?Math.round(set.w*220.462262)/100:set.w})))
      }
      s.workouts.push({...w,entries,prs:[],vol:sessionVolume({...w,entries},s)})
      s.workouts.sort((a,b)=>a.start-b.start)
    })
    setChoices(null)
    location.hash = '/history'
  }
  return <>
    <button type="button" style={{font:'inherit',color:'inherit',padding:'8px 0'}} onClick={open} disabled={working}>{working?'Loading…':'Import'}</button>
    {choices && <dialog ref={node=>{if(node && !node.open)node.showModal()}} onCancel={()=>setChoices(null)}
      style={{margin:'auto',width:'min(90vw,420px)',maxHeight:'78vh',overflow:'auto',background:'var(--bg)',color:'inherit',border:'1px solid #888',borderRadius:20,padding:20}}>
      <h2>Import from Pulse</h2>
      <p style={{padding:'14px 0',lineHeight:1.5}}>{message}</p>
      <button onClick={()=>setChoices(null)} style={{color:'var(--green)',padding:'12px 0'}}>Close</button>
      {choices.map(w=><button key={w.id} style={{display:'block',width:'100%',textAlign:'start',padding:'16px 0',color:'inherit',borderTop:'1px solid #7775'}} onClick={()=>add(w)}>{w.d} · {w.name}</button>)}
      <h2 style={{marginTop:18}}>Training plans</h2>
      <p style={{padding:'14px 0'}}>Add routines without changing your weekly schedule. By openGym · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></p>
      {programmes.map(p=><details key={p.title} style={{padding:'12px 0',borderTop:'1px solid #7775'}}>
        <summary style={{cursor:'pointer'}}>{p.title} · {p.duration} min</summary>
        <p style={{padding:'10px 0',lineHeight:1.5}}>{p.description}</p>
        {p.sessions.map(session=><p key={session.name} style={{padding:'4px 0'}}>{session.name} · {session.exercises.length} exercises</p>)}
        <button style={{color:'var(--green)',padding:'14px 0'}} onClick={()=>addPlan(p)}>Add routines</button>
      </details>)}
    </dialog>}
  </>
}
