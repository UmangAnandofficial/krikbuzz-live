import {fork} from 'node:child_process'
import {existsSync} from 'node:fs'
import {abusive,answerOptions,refusal,phrases,highlights} from './facts.js'

export function createAI(enabled=true) {
  let worker,ready=false,serial=0
  const pending=new Map()
  const file=process.env.MODEL_PATH||'models/qwen.gguf'
  if(enabled && existsSync(file)){
    worker=fork(new URL('./model.js',import.meta.url),[],{execArgv:[]})
    worker.on('message',m=>{
      if(m.ready){ready=true;console.info('Local language model ready')}
      else pending.get(m.id)?.(m.value)
    })
    worker.on('error',()=>console.warn('AI worker unavailable'))
    worker.on('exit',()=>{
      ready=false
      for(const done of pending.values())done(null)
    })
  }else if(enabled)console.warn('Run npm run model for Qwen. Using facts-only mode.')
  function generate(prompt,parts,temperature=0,ms=3600) {
    if(!ready||pending.size>=12)return Promise.resolve(null)
    return new Promise(resolve=>{
      const id=++serial
      const timer=setTimeout(()=>finish(null),ms)
      function finish(value){pending.delete(id);clearTimeout(timer);resolve(value)}
      pending.set(id,finish)
      worker.send({id,prompt,parts,temperature,deadline:Date.now()+ms},e=>{if(e)finish(null)})
    })
  }
  async function commentary(b){
    const parts=phrases(b)
    const value=await generate('Write one line of live cricket commentary. '+b.bowler+' to '+b.batter+': '+(b.shot||b.dismissal||b.extra)+', '+b.runs+' runs. Score '+b.score.runs+'/'+b.score.wickets+'.',parts,1.1,4500)
    return parts[0].some(x=>parts[1].some(y=>x+' '+y===value))?value:null
  }
  async function moderate(text) {
    if(abusive(text))return false
    const label=await generate('Moderate cricket chat. Classify as SAFE for normal sports talk, cheers or greetings. BLOCK direct personal insults, hateful speech or threats. "Nice shot!" SAFE. "hello" SAFE. "You are disgusting" BLOCK. No explanations. Message: '+JSON.stringify(text)+'\nLabel:',[['SAFE','BLOCK']],0,2100)
    return label!=='BLOCK'
  }
  async function ask(q,state,previous,last){
    const options=answerOptions(q,state,previous,last)
    const keys=Object.keys(options)
    if(!keys.length)return {answer:refusal,source:'refusal'}
    const intents={top:'top scorer',score:'score and wickets',strike:'current batters',rate:'run rate',target:'chase target',last:'last ball',over:'this over',best:'top bowler',batter:'player runs',bowler:'bowler stats',boundaries:'boundaries and extras'}
    const intent=await generate('Classify this question about a cricket match. Choose the statistic requested. Question: '+JSON.stringify(q)+'\nStatistic:',[keys.map(k=>intents[k])])
    const chosen=keys.find(k=>intents[k]===intent)??keys[0]
    const answer=options[chosen]
    // Numeric strings and names can only come from a validated server-side statistic.
    const parts=[['','Scorecard:','Live update:'],[answer]]
    const intro=await generate('Answer briefly using only the supplied cricket fact. '+q+' Fact: '+answer,parts,.35)
    return {answer:parts[0].some(p=>p&&intro===p+' '+answer)?intro:answer,source:intent?'ai':'facts'}
  }
  async function summary(s){
    const {lines}=highlights(s)
    const leads=await generate('Give the most important highlight first. Choose batting, score or finish. '+lines.join(' '),[['batting','score','finish']],.3)
    const order={batting:[1,0,2],score:[0,1,2],finish:[2,0,1]}[leads]
    return order?{source:'ai',lines:order.map(i=>lines[i])}:null
  }
  return {commentary,moderate,ask,summary,status:()=>ready?'Qwen2.5-0.5B':worker?.connected?'loading':'facts',close:()=>worker?.kill()}
}
