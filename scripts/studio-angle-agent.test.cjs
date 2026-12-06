const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
for(const file of ['studio.html','studio2.html'].filter(f=>fs.existsSync(path.join(__dirname,'..',f)))) test(file+': batch agent persists compatible choices and sends them with the actual Apply request',async()=>{
    const html=read(file),nodes=new Map(),saved=new Map(),calls=[];
    const node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',options:[],style:{}});return nodes.get(id);};
    node('avAgentEffort').options=['auto','none','low','medium','high','xhigh','max'].map(value=>({value,disabled:false}));
    const form=Array.from({length:6},()=>({az:'front view',el:'eye-level shot',dist:'medium shot',extra:'Blue robot'}));
    const body=node('angleViewsBody');body.querySelector=s=>node(s.slice(1));
    const c=vm.createContext({$:node,TextEncoder,localStorage:{getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)},
        _angleViewsKey:()=> 'owner_agent',_avReadForm:()=>form,_shotFromParts:()=>({label:'Front'}),imageId:'ref',API:'https://studio.test',_user:{tokens:1000},_angleViewsEditing:6,
        fetchT:async(url,init,timeout)=>{calls.push({url,body:JSON.parse(init.body),timeout});return {status:200,json:async()=>({ok:true,views:form.map(v=>({...v,prompt:'Gold robot'})),tokens_remaining:995})};},
        _avWriteForm(){},_avSetUndoVisible(){},_avSwitchTab(){},showNotif(){},requireLogin(){},
    });
    vm.runInContext(read('assets/studio-angle-agent.js'),c);
    c.avAgentRestoreSettings();assert.equal(node('avAgentModel').value,'gpt-6-luna');assert.equal(node('avAgentEffort').value,'low');
    node('avAgentEffort').value='max';c.avAgentSettingsChanged();node('avAgentEffort').value='low';c.avAgentRestoreSettings();assert.equal(node('avAgentEffort').value,'max');
    node('avAgentEffort').value='none';node('avAgentModel').value='gpt-6.2-sol';c.avAgentSettingsChanged();assert.equal(node('avAgentEffort').value,'low');assert.equal(node('avAgentEffort').options[1].disabled,true);
    node('avAgentModel').value='gpt-6-luna';node('avAgentEffort').value='high';node('avAgentInstructions').value='Add gold trim';c.avAgentSettingsChanged();
    vm.runInContext(html.slice(html.indexOf('async function generateAnglePrompts(){'),html.indexOf('function openAngleViewsConfig(){')),c);
    await c.generateAnglePrompts();assert.equal(calls.length,1);assert.equal(calls[0].body.model,'gpt-6-luna');assert.equal(calls[0].body.reasoning_effort,'high');assert.equal(calls[0].body.views.length,6);assert.equal(calls[0].timeout,270000);
    assert.equal(c._user.tokens,995);assert.match(node('avAgentCostHint').textContent,/unused tokens refunded/);
    assert.match(html,/avAgentControlsHtml\(\)/);assert.match(html,/avAgentRestoreSettings\(\)/);
});
