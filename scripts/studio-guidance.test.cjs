const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {drawMark,point,maskSelection}=require('../assets/studio-guidance-editor.js');
test('drawing coordinates stay aligned under zoom and mask shapes are filled',()=>{
    assert.deepEqual(point({clientX:250,clientY:150},{left:50,top:50,width:400,height:200}),{x:.5,y:.5});
    assert.deepEqual(point({clientX:-20,clientY:400},{left:50,top:50,width:400,height:200}),{x:0,y:1});
    const calls=[],ctx=new Proxy({},{get:(o,k)=>k in o?o[k]:(...args)=>calls.push([k,...args])});
    const mark={tool:'ellipse',color:'#ff0000',size:.01,points:[{x:.2,y:.3},{x:.8,y:.7}]};
    drawMark(ctx,mark,1000,500,true);assert.ok(calls.some(c=>c[0]==='fill'));assert.ok(!calls.some(c=>c[0]==='stroke'));
    calls.length=0;drawMark(ctx,{...mark,tool:'arrow'},1000,500);assert.equal(calls.filter(c=>c[0]==='stroke').length,2);
    calls.length=0;drawMark(ctx,{...mark,tool:'erase'},1000,500);assert.equal(ctx.globalCompositeOperation,'destination-out');
});
test('imported mask preview inverts alpha: transparent areas are selected, opaque areas are untouched',()=>{
    const data={data:Uint8ClampedArray.from([1,2,3,0,4,5,6,255,7,8,9,128])};
    const canvas={width:3,height:1,getContext:()=>({getImageData:()=>data,putImageData(){}})};
    maskSelection(canvas);assert.deepEqual([data.data[3],data.data[7],data.data[11]],[255,0,127]);
});
function fixture(){
    const nodes=new Map(),calls=[];let finish;
    const node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',style:{},options:[],disabled:false,textContent:''});return nodes.get(id);};
    const c=vm.createContext({console,FormData,File,Event,Response,_user:{id:'owner'},_generateRefs:[{id:'ref',url:'/ref.png',w:2,h:2}],_generateModel:'latest',_generateFormat:'png',_generateCount:1,_GEN_MODEL_CAPS:{latest:{supportsMarkup:true}},
      $:node,document:{querySelectorAll:()=>[],querySelector:()=>null,createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:new Uint8Array(16)})})})},
      createImageBitmap:async()=>({width:2,height:2,close(){}}),genGetEffectiveModel:()=> 'latest',persistGenerateState(){},genUpdateCostLabel(){},attachScreenCopy:async()=>{},API:'',friendlyGenError:x=>x,showNotif(){},requireLogin(){},
      fetchT:async(url,init)=>{calls.push({url,body:init.body});return await new Promise(resolve=>finish=resolve);},
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/studio-image-controls.js'),'utf8'),c);
    return {c,calls,node,eval:code=>vm.runInContext(code,c),finish:()=>finish(Response.json({id:'guide',url:'/guide.png'}))};
}
test('saved guidance keeps an editable document and cannot silently switch between markup and mask',async()=>{
    const f=fixture();f.c.genSetGuidanceType('markup');
    const promise=f.c.genSaveGuidanceFile(new File(['png'],'markup.png',{type:'image/png'}),f.c._generateRefs[0],'markup',{version:1,marks:[]});
    await new Promise(resolve=>setImmediate(resolve));f.finish();await promise;
    assert.equal(f.c.genGetAdvancedPayload().guidance_image_id,'guide');assert.equal(f.eval('_generateGuidance.document.version'),1);
    assert.equal(f.calls[0].body.get('image').name,'markup.png');
    f.c.genSetGuidanceType('mask');assert.equal(f.c.genGetAdvancedPayload().guidance_image_id,undefined);assert.match(f.c.genValidateAdvancedSettings(),/Draw/);
    f.c.genSetGuidanceType('markup');assert.equal(f.c.genGetAdvancedPayload().guidance_image_id,'guide');
    f.c.genClearGuidance();assert.equal(f.c.genGetAdvancedPayload().guidance_image_id,undefined);assert.equal(f.c.genValidateAdvancedSettings(),'');
});
test('a late upload cannot attach a cleared layer or one for a different reference',async()=>{
    for(const change of ['clear','reference','account']){
        const f=fixture();f.c.genSetGuidanceType('markup');
        const promise=f.c.genSaveGuidanceFile(new File(['png'],'markup.png',{type:'image/png'}),f.c._generateRefs[0],'markup');
        await new Promise(resolve=>setImmediate(resolve));
        if(change==='clear')f.c.genClearGuidance();if(change==='reference')f.c._generateRefs[0]={id:'another'};if(change==='account')f.c._user={id:'another'};
        f.finish();await assert.rejects(promise,/changed/);assert.equal(f.eval('_generateGuidance'),null);assert.equal(f.eval('_genGuidanceUploadPending'),false);
    }
});
