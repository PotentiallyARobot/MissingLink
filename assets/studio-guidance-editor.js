/* Separate, full-resolution drawing layers for Create's first reference. */
(function(root){
    'use strict';
    const MAX_PIXELS=16777216, MAX_MARKS=200;
    const tools=[['brush','Brush','B'],['arrow','Arrow','A'],['ellipse','Circle','C'],['rect','Box','R'],['text','Label','T'],['erase','Eraser','E'],['pan','Pan','H']];
    const colors=[['#ff5d68','Coral'],['#58b6ff','Blue'],['#ffd05a','Yellow'],['#6ee7b7','Green'],['#ffffff','White']];
    const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
    const clone=value=>JSON.parse(JSON.stringify(value));
    function point(event,rect){return {x:clamp((event.clientX-rect.left)/rect.width,0,1),y:clamp((event.clientY-rect.top)/rect.height,0,1)};}
    function drawMark(ctx,mark,w,h,mask=false){
        ctx.save();
        if(mark.tool==='clear'){ctx.clearRect(0,0,w,h);ctx.restore();return;}
        ctx.globalCompositeOperation=mark.tool==='erase'?'destination-out':'source-over';
        ctx.strokeStyle=ctx.fillStyle=mask?'#ffffff':mark.color;
        ctx.lineWidth=mark.size*Math.min(w,h);ctx.lineCap='round';ctx.lineJoin='round';
        const start=mark.points[0],end=mark.points[mark.points.length-1];
        const x=start.x*w,y=start.y*h,ex=end.x*w,ey=end.y*h;
        if(mark.tool==='text'){
            ctx.font=`600 ${Math.max(12,ctx.lineWidth*5)}px system-ui, sans-serif`;
            ctx.textBaseline='top';ctx.fillText(mark.text,x,y);
        }else if(mark.tool==='ellipse'||mark.tool==='rect'){
            ctx.beginPath();
            if(mark.tool==='ellipse')ctx.ellipse((x+ex)/2,(y+ey)/2,Math.abs(ex-x)/2,Math.abs(ey-y)/2,0,0,Math.PI*2);
            else ctx.rect(Math.min(x,ex),Math.min(y,ey),Math.abs(ex-x),Math.abs(ey-y));
            if(mask)ctx.fill();else ctx.stroke();
        }else{
            ctx.beginPath();ctx.moveTo(x,y);
            for(const p of mark.points.slice(1))ctx.lineTo(p.x*w,p.y*h);
            if(mark.points.length===1){ctx.arc(x,y,ctx.lineWidth/2,0,Math.PI*2);ctx.fill();}else ctx.stroke();
            if(mark.tool==='arrow'){
                const angle=Math.atan2(ey-y,ex-x),length=Math.max(ctx.lineWidth*4,Math.min(w,h)*.018);
                ctx.beginPath();ctx.moveTo(ex,ey);ctx.lineTo(ex-length*Math.cos(angle-.5),ey-length*Math.sin(angle-.5));
                ctx.moveTo(ex,ey);ctx.lineTo(ex-length*Math.cos(angle+.5),ey-length*Math.sin(angle+.5));ctx.stroke();
            }
        }
        ctx.restore();
    }
    // In a mask, transparent means edit. The editor paints a colored selection;
    // only export inverts that selection into the provider's alpha convention.
    function maskSelection(canvas){
        const ctx=canvas.getContext('2d'),data=ctx.getImageData(0,0,canvas.width,canvas.height);
        for(let i=0;i<data.data.length;i+=4){data.data[i]=255;data.data[i+1]=93;data.data[i+2]=104;data.data[i+3]=255-data.data[i+3];}
        ctx.putImageData(data,0,0);return canvas;
    }
    function previewFromLayer(layer,mode){
        const preview=document.createElement('canvas'),scale=Math.min(1,320/Math.max(layer.width,layer.height));
        preview.width=Math.max(1,Math.round(layer.width*scale));preview.height=Math.max(1,Math.round(layer.height*scale));
        preview.getContext('2d').drawImage(layer,0,0,preview.width,preview.height);
        if(mode==='mask')maskSelection(preview);
        return preview.toDataURL('image/png');
    }
    function toBlob(canvas){return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Could not prepare this drawing.')),'image/png'));}
    async function loadBitmap(url,signal){
        const response=await fetch(url,{credentials:'same-origin',signal});
        if(!response.ok)throw new Error('This image could not be loaded. Add it as a reference again.');
        return createImageBitmap(await response.blob());
    }
    let session=null;
    function mount(){
        const dialog=document.createElement('dialog');dialog.className='sge';dialog.setAttribute('aria-labelledby','sgeTitle');
        dialog.innerHTML=`<div class="sge-shell">
          <header class="sge-header"><div><div class="sge-eyebrow">EDIT GUIDANCE</div><h2 id="sgeTitle">Draw on your reference</h2><p id="sgeReference"></p></div><button type="button" data-action="close" class="sge-close" aria-label="Close drawing editor">×</button></header>
          <div class="sge-toolbar" role="toolbar" aria-label="Drawing tools"><div class="sge-modes"><button type="button" data-mode="markup">Draw notes</button><button type="button" data-mode="mask">Paint edit area</button></div><span class="sge-divider"></span>${tools.filter(t=>['brush','arrow','ellipse','erase'].includes(t[0])).map(([id,label,key])=>`<button type="button" data-tool="${id}" title="${label} (${key})" aria-pressed="false">${label}</button>`).join('')}<button type="button" data-action="undo" title="Undo (Ctrl+Z)">↶ Undo</button><button type="button" data-action="redo" title="Redo (Ctrl+Shift+Z)">↷ Redo</button><details class="sge-more"><summary>More</summary><div>${tools.filter(t=>['rect','text','pan'].includes(t[0])).map(([id,label,key])=>`<button type="button" data-tool="${id}" title="${label} (${key})" aria-pressed="false">${label}</button>`).join('')}<button type="button" data-action="clear">Clear drawing</button></div></details></div>
          <div class="sge-options"><div class="sge-colors" role="group" aria-label="Drawing color">${colors.map(([color,label])=>`<button type="button" data-color="${color}" style="--swatch:${color}" aria-label="${label}" title="${label}" aria-pressed="false"></button>`).join('')}</div><label class="sge-width">Size <input id="sgeSize" type="range" min="2" max="64" value="6"><output id="sgeSizeValue">6</output></label><label class="sge-label-text" hidden>Label text <input id="sgeLabel" maxlength="100" placeholder="e.g. add a window"></label><label class="sge-visibility"><input id="sgeVisible" type="checkbox" checked> Show layer</label><div class="sge-zoom"><button type="button" data-action="zoom-out" aria-label="Zoom out">−</button><output id="sgeZoom">Fit</output><button type="button" data-action="zoom-in" aria-label="Zoom in">+</button><button type="button" data-action="fit">Fit</button></div></div>
          <div class="sge-viewport" tabindex="0" aria-label="Drawing workspace"><div class="sge-artboard"><img alt="Reference image" draggable="false"><canvas id="sgeCanvas" aria-label="Draw your edit guidance on the reference image"></canvas></div><div class="sge-loading" role="status">Loading reference…</div></div>
          <div class="sge-description"><span class="sge-mode-badge"></span><span id="sgeHelp"></span></div>
          <label class="sge-prompt">Describe your edit<textarea id="sgePrompt" rows="2" maxlength="32000" placeholder="e.g. Replace the object inside the red circle with a ceramic vase. Keep the rest of the scene."></textarea></label>
          <footer class="sge-footer"><span id="sgeStatus" role="status" aria-live="polite"></span><button type="button" data-action="close">Cancel</button><button type="button" data-action="apply" class="sge-primary">Use this layer</button></footer>
        </div>`;
        document.body.appendChild(dialog);return dialog;
    }
    async function open(options){
        if(session)return;
        const dialog=mount(),q=s=>dialog.querySelector(s),canvas=q('canvas'),viewport=q('.sge-viewport'),artboard=q('.sge-artboard');
        const state=session={dialog,abort:new AbortController(),options,mode:options.mode==='mask'?'mask':'markup',modes:{},marks:[],cursor:0,current:null,tool:'ellipse',color:colors[0][0],size:6,zoom:1,fit:1,fitView:true,ready:false,busy:false,base:null,baseUrl:null,frame:0,previousFocus:document.activeElement};
        state.tool=state.mode==='mask'?'brush':'ellipse';
        const close=()=>{
            if(state.busy)return;
            state.abort.abort();state.resize?.disconnect();cancelAnimationFrame(state.frame);
            state.bitmap?.close();new Set([state.base,...Object.values(state.modes).map(m=>m.base)]).forEach(b=>b?.close());if(state.imageUrl)URL.revokeObjectURL(state.imageUrl);
            dialog.close();dialog.remove();session=null;state.previousFocus?.focus();
        };
        const status=message=>{q('#sgeStatus').textContent=message;};
        function sync(){
            dialog.querySelectorAll('[data-mode]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.mode===state.mode));b.disabled=state.busy||!state.ready||(b.dataset.mode==='mask'&&options.allowMask===false)||(b.dataset.mode==='markup'&&options.allowMarkup===false);});
            dialog.querySelectorAll('[data-tool]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.tool===state.tool));b.disabled=state.busy||!state.ready||(state.mode==='mask'&&['arrow','text'].includes(b.dataset.tool));});
            dialog.querySelectorAll('[data-color]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.color===state.color)));
            q('.sge-colors').hidden=state.mode==='mask';q('.sge-label-text').hidden=state.tool!=='text';
            q('[data-action="undo"]').disabled=state.busy||!state.cursor;q('[data-action="redo"]').disabled=state.busy||state.cursor>=state.marks.length;
            q('[data-action="apply"]').disabled=state.busy||!state.ready;
            q('[data-action="apply"]').textContent=state.busy?'Saving layer…':'Use this layer';
            dialog.querySelectorAll('[data-action="close"], [data-action="clear"], input, textarea').forEach(el=>{el.disabled=state.busy;});
            canvas.style.cursor=state.tool==='pan'?'grab':state.tool==='text'?'text':'crosshair';
            q('#sgeSizeValue').textContent=String(state.size);q('#sgeZoom').textContent=Math.round(state.zoom*100)+'%';
        }
        function render(){
            state.frame=0;const ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);
            if(state.base)ctx.drawImage(state.base,0,0,canvas.width,canvas.height);
            for(const mark of state.marks.slice(0,state.cursor))drawMark(ctx,mark,canvas.width,canvas.height,state.mode==='mask');
            if(state.current&&!state.current.pan)drawMark(ctx,state.current,canvas.width,canvas.height,state.mode==='mask');
            if(state.mode==='mask'){ctx.save();ctx.globalCompositeOperation='source-in';ctx.fillStyle='#ff5d68';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.restore();}
            canvas.style.opacity=q('#sgeVisible').checked?(state.mode==='mask'?'.5':'1'):'0';
        }
        function redraw(){if(!state.frame)state.frame=requestAnimationFrame(render);}
        function layout(fit=false){
            if(!state.ready)return;
            state.fit=Math.min((viewport.clientWidth-48)/canvas.width,(viewport.clientHeight-48)/canvas.height,1);
            if(fit)state.zoom=state.fit;
            state.zoom=clamp(state.zoom,Math.min(state.fit,.1),4);
            artboard.style.width=canvas.width*state.zoom+'px';artboard.style.height=canvas.height*state.zoom+'px';sync();
        }
        function commit(mark){
            if(state.cursor>=MAX_MARKS&&mark.tool!=='clear'){status('Save and reopen this drawing to add more marks.');return;}
            state.marks.splice(state.cursor);state.marks.push(mark);state.cursor++;redraw();sync();status('Changes are saved when you choose “Use this layer”.');
        }
        function action(name){
            if(name==='close'){close();return;}
            if(state.busy||!state.ready)return;
            if(name==='undo'&&state.cursor)state.cursor--;
            if(name==='redo'&&state.cursor<state.marks.length)state.cursor++;
            if(name==='clear'){commit({tool:'clear'});return;}
            if(name==='fit'){state.fitView=true;layout(true);}
            if(name==='zoom-in'||name==='zoom-out'){state.fitView=false;state.zoom*=name==='zoom-in'?1.25:.8;layout();}
            if(name==='apply'){apply();return;}
            redraw();sync();
        }
        async function apply(){
            if(state.current)return;
            render();
            const ctx=canvas.getContext('2d'),pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
            let visible=false;for(let i=3;i<pixels.length;i+=4)if(pixels[i]){visible=true;break;}
            if(!visible){status(state.mode==='mask'?'Paint an area to edit first.':'Draw a mark or add a label first.');return;}
            state.busy=true;sync();status('Saving your guidance layer…');
            try{
                const output=document.createElement('canvas');output.width=canvas.width;output.height=canvas.height;
                const out=output.getContext('2d');
                if(state.mode==='mask'){out.fillStyle='#ffffff';out.fillRect(0,0,output.width,output.height);out.globalCompositeOperation='destination-out';}
                out.drawImage(canvas,0,0);
                const blob=await toBlob(output);
                const documentState={version:1,mode:state.mode,w:canvas.width,h:canvas.height,baseUrl:state.baseUrl,marks:clone(state.marks.slice(0,state.cursor))};
                await options.onApply(new File([blob],state.mode==='mask'?'edit-area.png':'markup.png',{type:'image/png'}),documentState,q('#sgePrompt').value);
                state.busy=false;close();
            }catch(error){state.busy=false;sync();status(error.message||'Could not save this layer. Your drawing is still here.');}
        }
        dialog.addEventListener('click',event=>{
            const button=event.target.closest('button');if(!button||button.disabled)return;
            if(button.dataset.action)action(button.dataset.action);
            if(button.dataset.tool){state.tool=button.dataset.tool;q('.sge-more').open=false;sync();}
            if(button.dataset.color){state.color=button.dataset.color;sync();}
            if(button.dataset.mode&&button.dataset.mode!==state.mode){
                state.modes[state.mode]={marks:state.marks,cursor:state.cursor,base:state.base,baseUrl:state.baseUrl};
                state.mode=button.dataset.mode;Object.assign(state,state.modes[state.mode]||{marks:[],cursor:0,base:null,baseUrl:null});
                state.current=null;state.tool=state.mode==='mask'?'brush':'ellipse';describeMode();render();sync();
            }
        });
        q('#sgeSize').addEventListener('input',e=>{state.size=Number(e.target.value);sync();});
        q('#sgeVisible').addEventListener('change',redraw);
        dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
        dialog.addEventListener('keydown',e=>{
            e.stopPropagation();if(state.busy)return;
            if(e.key==='Escape'){e.preventDefault();close();return;}
            if(/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))return;
            if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();action(e.shiftKey?'redo':'undo');return;}
            if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();action('redo');return;}
            const next=tools.find(t=>t[2].toLowerCase()===e.key.toLowerCase());
            if(next&&!e.ctrlKey&&!e.metaKey&&!e.altKey){const b=q('[data-tool="'+next[0]+'"]');if(!b.disabled){e.preventDefault();state.tool=next[0];sync();}}
        });
        canvas.addEventListener('pointerdown',e=>{
            if(!state.ready||state.busy||state.current||(e.button!==0&&e.button!==1))return;
            e.preventDefault();canvas.setPointerCapture(e.pointerId);state.pointer=e.pointerId;
            if(state.tool==='pan'||e.button===1){state.current={pan:true,x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};return;}
            if(!q('#sgeVisible').checked){q('#sgeVisible').checked=true;redraw();}
            const p=point(e,canvas.getBoundingClientRect());
            const mark={tool:state.tool,color:state.color,size:state.size/Math.min(canvas.width,canvas.height)/state.zoom,points:[p]};
            if(state.tool==='text'){
                mark.text=q('#sgeLabel').value.trim();
                if(!mark.text){status('Type a label, then click where it should go.');q('#sgeLabel').focus();return;}
                commit(mark);return;
            }
            state.current=mark;redraw();
        });
        canvas.addEventListener('pointermove',e=>{
            const mark=state.current;if(!mark||state.pointer!==e.pointerId)return;e.preventDefault();
            if(mark.pan){viewport.scrollLeft=mark.left+mark.x-e.clientX;viewport.scrollTop=mark.top+mark.y-e.clientY;return;}
            const p=point(e,canvas.getBoundingClientRect());
            if(['brush','erase'].includes(mark.tool)){
                const last=mark.points[mark.points.length-1];
                if(mark.points.length<2500&&Math.hypot(p.x-last.x,p.y-last.y)>.0005)mark.points.push(p);
            }else mark.points[1]=p;
            redraw();
        });
        function finish(e,cancel=false){
            if(state.pointer!==e.pointerId)return;
            const mark=state.current;state.current=null;
            if(mark&&!mark.pan&&!cancel){
                if(['brush','erase'].includes(mark.tool)||mark.points.length>1&&Math.hypot(mark.points[1].x-mark.points[0].x,mark.points[1].y-mark.points[0].y)>.002)commit(mark);
            }
            if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);redraw();
        }
        canvas.addEventListener('pointerup',e=>finish(e));canvas.addEventListener('pointercancel',e=>finish(e,true));
        function describeMode(){
            q('#sgeTitle').textContent=state.mode==='mask'?'Paint where the edit should happen':'Draw on your reference';
            q('.sge-mode-badge').textContent=state.mode==='mask'?'EDIT AREA':'DRAW NOTES';
            q('#sgeHelp').textContent=state.mode==='mask'?'Painted areas guide the edit. Erase to remove a selection. The model may adjust nearby details.':'Circle or point at what you want to change, then describe it below.';
        }
        describeMode();
        q('#sgePrompt').value=options.prompt||'';
        q('#sgeReference').textContent=options.reference.filename||'First reference image';
        sync();dialog.showModal();q('[data-action="close"]').focus();
        try{
            state.bitmap=await loadBitmap(options.reference.url,state.abort.signal);
            if(session!==state){state.bitmap.close();return;}
            const w=state.bitmap.width,h=state.bitmap.height;
            if(w*h>MAX_PIXELS)throw new Error('Use a reference smaller than 16 megapixels to draw guidance.');
            canvas.width=w;canvas.height=h;
            const bitmapCanvas=document.createElement('canvas');bitmapCanvas.width=w;bitmapCanvas.height=h;bitmapCanvas.getContext('2d').drawImage(state.bitmap,0,0);
            const imageBlob=await toBlob(bitmapCanvas);if(session!==state)return;
            state.imageUrl=URL.createObjectURL(imageBlob);q('img').src=state.imageUrl;
            q('#sgeReference').textContent=(options.reference.filename||'First reference image')+' · '+w+' × '+h;
            const doc=options.document;
            if(doc?.version===1&&doc.mode===state.mode&&doc.w===w&&doc.h===h&&Array.isArray(doc.marks)&&doc.marks.length<MAX_MARKS){
                state.marks=clone(doc.marks.slice(-MAX_MARKS));state.cursor=state.marks.length;state.baseUrl=doc.baseUrl||null;
            }else state.baseUrl=options.layerUrl||null;
            if(state.baseUrl){
                const base=await loadBitmap(state.baseUrl,state.abort.signal);
                if(base.width!==w||base.height!==h){base.close();throw new Error('The saved layer does not match this reference. Clear the layer to start again.');}
                const source=document.createElement('canvas');source.width=w;source.height=h;source.getContext('2d').drawImage(base,0,0);base.close();
                if(state.mode==='mask')maskSelection(source);
                state.base=await createImageBitmap(source);
            }
            if(session!==state){state.base?.close();return;}
            state.ready=true;q('.sge-loading').hidden=true;
            state.resize=new ResizeObserver(()=>layout(state.fitView));state.resize.observe(viewport);layout(true);render();sync();
            status('Your original image stays unchanged.');
        }catch(error){if(session===state){q('.sge-loading').textContent=error.message;status('Close the editor and try again.');}}
    }
    const api={open,drawMark,point,previewFromLayer,maskSelection};
    if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.StudioGuidanceEditor=api;
})(typeof window!=='undefined'?window:globalThis);
