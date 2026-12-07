// Additional Image API controls shared by Studio and the Explore preview.
// Capability reference: https://developers.openai.com/api/docs/guides/image-generation
let _generateComplexity = 'auto';
let _generateFrameCount = 9;
let _generateFrameDuration = 200;
let _generateSvgModel = '';
let _generateSvgEffort = 'auto';
let _generateGuidanceType = 'none';
let _generateGuidance = null;
let _genGuidanceUploadPending = false;
let _genGuidanceRevision = 0;
let _generateGoogleAspect = 'auto';
let _generateGoogleResolution = '1K';
let _generateGoogleThinking = 'auto';
const _GEN_GOOGLE_RATIOS = ['1:1','2:3','3:2','3:4','4:3','4:5','5:4','9:16','16:9','21:9'];
function genIsGoogle(model = _generateModel){ return _GEN_MODEL_CAPS[model]?.provider === 'google'; }

function genMaxCount(){ return ['gif', 'svg'].includes(_generateFormat) ? 1 : 4; }
function genAdvancedState(){
    return { complexity: _generateComplexity, frameCount: _generateFrameCount,
        frameDuration: _generateFrameDuration, svgModel: _generateSvgModel, svgEffort: _generateSvgEffort,
        guidanceType: _generateGuidanceType, guidance: _generateGuidance,
        googleAspect:_generateGoogleAspect, googleResolution:_generateGoogleResolution, googleThinking:_generateGoogleThinking };
}
function genRestoreAdvancedState(d){
    _generateGoogleAspect = [..._GEN_GOOGLE_RATIOS,'auto','1:4','4:1','1:8','8:1'].includes(d.googleAspect) ? d.googleAspect : 'auto';
    _generateGoogleResolution = ['1K','2K','4K'].includes(d.googleResolution) ? d.googleResolution : '1K';
    _generateGoogleThinking = ['auto','minimal','medium','high'].includes(d.googleThinking) ? d.googleThinking : 'auto';
    _generateComplexity = ['auto','low','medium','high'].includes(d.complexity) ? d.complexity : 'auto';
    _generateFrameCount = genBoundNumber(d.frameCount, 9, 2, 16);
    _generateFrameDuration = Math.round(genBoundNumber(d.frameDuration, 200, 20, 2000) / 10) * 10;
    _generateSvgModel = typeof d.svgModel === 'string' ? d.svgModel.slice(0, 100) : '';
    _generateSvgEffort = ['auto','none','minimal','low','medium','high','xhigh','max'].includes(d.svgEffort) ? d.svgEffort : 'auto';
    _generateGuidanceType = ['none','markup','mask'].includes(d.guidanceType) ? d.guidanceType : 'none';
    _generateGuidance = d.guidance && typeof d.guidance.id === 'string' && typeof d.guidance.referenceId === 'string' ? {type:_generateGuidanceType,...d.guidance} : null;
}
function genBoundNumber(value, fallback, min, max){
    if (value === null || value === undefined || value === '') return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}
function genGetAdvancedPayload(){
    const caps = _GEN_MODEL_CAPS[genGetEffectiveModel()] || {};
    const result = {};
    if (genIsGoogle()) {
        result.aspect_ratio = _generateGoogleAspect;
        result.image_size = _generateGoogleResolution;
        if (caps.thinkingLevels?.includes(_generateGoogleThinking)) result.thinking_level = _generateGoogleThinking;
    }
    if (caps.supportsComplexity && _generateComplexity !== 'auto') result.complexity = _generateComplexity;
    if (_generateFormat === 'gif') {
        result.frame_count = _generateFrameCount;
        result.frame_duration_ms = _generateFrameDuration;
    }
    if (_generateFormat === 'svg' && _generateSvgModel.trim()) {
        result.svg = { model: _generateSvgModel.trim() };
        if (_generateSvgEffort !== 'auto') result.svg.reasoning = { effort: _generateSvgEffort };
    }
    if (_generateGuidanceType !== 'none' && _generateGuidance && _generateGuidance.type === _generateGuidanceType && _generateGuidance.referenceId === _generateRefs.find(Boolean)?.id) {
        result.guidance_type = _generateGuidanceType;
        result.guidance_image_id = _generateGuidance.id;
    }
    return result;
}
function genValidateAdvancedSettings(){
    if (_genGuidanceUploadPending) return 'Wait for the edit guidance image to finish uploading.';
    if (_generateFormat === 'svg' && _generateSvgModel && !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(_generateSvgModel.trim())) return 'Enter a valid SVG author model, or leave it blank for the default.';
    if (_generateGuidanceType !== 'none') {
        if (genIsGoogle() && _generateGuidanceType === 'mask') return 'Google supports drawn instructions, not edit-area masks. Open Draw on image to add markup, or remove this mask.';
        const ref = _generateRefs.find(Boolean);
        if (!ref) return 'Add a reference image before using edit guidance.';
        if (!_generateGuidance || _generateGuidance.referenceId !== ref.id || _generateGuidance.type !== _generateGuidanceType) return 'Draw an edit guidance layer on the first reference, or upload a matching PNG.';
        if (_generateFormat === 'gif' && _generateGuidanceType === 'mask') return 'GIF output supports markup guidance, but not masks.';
        if (_generateGuidanceType === 'markup' && !_GEN_MODEL_CAPS[genGetEffectiveModel()]?.supportsMarkup) return 'Choose a model that supports markup guidance.';
    }
    return '';
}
function genSetComplexity(value){
    if (!_GEN_MODEL_CAPS[_generateModel]?.supportsComplexity) return;
    _generateComplexity = ['auto','low','medium','high'].includes(value) ? value : 'auto';
    persistGenerateState();
}
function genUpdateAnimation(commit = true){
    if (!commit) {
        const count = Number($('genFrameCount')?.value), duration = Number($('genFrameDuration')?.value);
        if (!Number.isFinite(count) || count < 2 || count > 16 || !Number.isFinite(duration) || duration < 20 || duration > 2000) return;
    }
    _generateFrameCount = genBoundNumber($('genFrameCount')?.value, 9, 2, 16);
    _generateFrameDuration = Math.round(genBoundNumber($('genFrameDuration')?.value, 200, 20, 2000) / 10) * 10;
    genSyncAdvancedControls(); persistGenerateState(); genUpdateCostLabel();
}
function genUpdateSvg(){
    _generateSvgModel = ($('genSvgModel')?.value || '').trim().slice(0,100);
    _generateSvgEffort = $('genSvgEffort')?.value || 'auto';
    genSyncAdvancedControls(); persistGenerateState();
}
function genSetGuidanceType(value){
    _genGuidanceRevision++;
    _generateGuidanceType = ['none','markup','mask'].includes(value) ? value : 'none';
    genSyncAdvancedControls(); persistGenerateState(); genUpdateCostLabel();
}
function genClearGuidance(){
    _genGuidanceRevision++;
    _generateGuidance = null;
    _generateGuidanceType = 'none';
    const input = $('genGuidanceFile'); if (input) input.value = '';
    genSyncAdvancedControls(); persistGenerateState(); genUpdateCostLabel();
}
async function genUploadGuidance(input){
    const file = input.files?.[0], ref = _generateRefs.find(Boolean);
    if (!file) return;
    if (!_user) { requireLogin(); input.value = ''; return; }
    if (!ref) { showNotif('Add the first reference image before uploading guidance.', 'error'); input.value = ''; return; }
    try { await genSaveGuidanceFile(file,ref,_generateGuidanceType); }
    catch(error) { showNotif(error.message || 'Guidance upload failed.', 'error'); }
    finally { input.value=''; }
}
async function genSaveGuidanceFile(file,ref,type,documentState){
    if (_genGuidanceUploadPending) throw new Error('Wait for the current layer to finish saving.');
    if (!_user) { requireLogin(); throw new Error('Sign in to save this layer.'); }
    if (file.type !== 'image/png' || file.size > 50 * 1024 * 1024) throw new Error('Choose a transparent PNG under 50 MB.');
    if (!['markup','mask'].includes(type)) throw new Error('Choose Markup or Edit area first.');
    const revision=_genGuidanceRevision, userId=_user.id;
    _genGuidanceUploadPending = true;
    genSyncAdvancedControls();
    try {
        let preview='',width=0,height=0;
        const bitmap = await createImageBitmap(file);
        try {
            width=bitmap.width;height=bitmap.height;
            if (bitmap.width * bitmap.height > 16777216) throw new Error('Guidance must contain no more than 16 megapixels.');
            if (ref.w && ref.h && (bitmap.width !== ref.w || bitmap.height !== ref.h)) throw new Error('Guidance must match the first reference image’s width and height.');
            const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
            const context = canvas.getContext('2d'); context.drawImage(bitmap,0,0);
            const rgba = context.getImageData(0,0,canvas.width,canvas.height).data;
            let transparent = false;
            for (let i=3;i<rgba.length;i+=4) if (rgba[i] < 255) { transparent = true; break; }
            if (!transparent) throw new Error('Use a PNG with transparent pixels; keep the guidance separate from the reference image.');
            if (typeof StudioGuidanceEditor !== 'undefined') preview=StudioGuidanceEditor.previewFromLayer(canvas,type);
        } finally { bitmap.close(); }
        const data = new FormData(); data.append('image',file); await attachScreenCopy(data,file);
        const response = await fetchT(`${API}/api/studio/upload`, { method:'POST',body:data }, 30000);
        const uploaded = await response.json();
        if (!response.ok || !uploaded.id || uploaded.error) throw new Error(friendlyGenError(uploaded.error || 'upload_failed'));
        if (_generateRefs.find(Boolean)?.id !== ref.id || _user?.id !== userId || _genGuidanceRevision !== revision) throw new Error('The reference or guidance settings changed. Open the current reference and try again.');
        _generateGuidanceType=type;
        _generateGuidance = { id:uploaded.id, referenceId:ref.id, name:file.name, type,
            url:uploaded.url || `${API}/api/studio/uploads/${encodeURIComponent(uploaded.id)}`, w:width,h:height,
            preview, ...(documentState?{document:documentState}:{}) };
    } finally { _genGuidanceUploadPending = false; genSyncAdvancedControls(); persistGenerateState(); genUpdateCostLabel(); }
}
function genAddGuidanceReference(){
    const index=_generateRefs.findIndex(r=>!r);
    if(index>=0)$('genSlotFile'+index)?.click();
}
function genOpenGuidanceEditor(type){
    const ref=_generateRefs.find(Boolean);
    if(!ref){genAddGuidanceReference();return;}
    if(_genGuidanceUploadPending)return;
    const caps=_GEN_MODEL_CAPS[genGetEffectiveModel()]||{};
    const mode=['markup','mask'].includes(type)?type:genIsGoogle()?'markup':_generateGuidanceType==='mask'||!caps.supportsMarkup?'mask':'markup';
    if(mode==='mask'&&genIsGoogle()){showNotif('Use markup instructions with Google. Edit-area masks require an OpenAI model.','error');return;}
    if(mode==='markup'&&!caps.supportsMarkup){showNotif('Choose Sunburst or Flare to draw markup.','error');return;}
    if(mode==='mask'&&_generateFormat==='gif'){showNotif('Choose PNG, JPEG or WebP to use an edit-area mask.','error');return;}
    const saved=_generateGuidance?.referenceId===ref.id&&_generateGuidance.type===mode?_generateGuidance:null;
    StudioGuidanceEditor.open({reference:ref,mode,allowMask:_generateFormat!=='gif'&&!genIsGoogle(),allowMarkup:!!caps.supportsMarkup,prompt:$('generatePrompt')?.value||'',
        document:saved?.document,layerUrl:saved?.url || (saved?.id?`${API}/api/studio/uploads/${encodeURIComponent(saved.id)}`:null),
        onApply:async(file,documentState,prompt)=>{
            if(_generateRefs.find(Boolean)?.id!==ref.id)throw new Error('The first reference changed. Close this editor and reopen it.');
            await genSaveGuidanceFile(file,ref,documentState.mode,documentState);
            const field=$('generatePrompt');if(field){field.value=prompt;field.dispatchEvent(new Event('input',{bubbles:true}));}
            showNotif(documentState.mode==='mask'?'Edit area attached. Ready when you are.':'Markup attached. Ready when you are.','success');
        }});
}
function genSyncAdvancedControls(){
    const caps = _GEN_MODEL_CAPS[_generateModel] || {};
    const effective = _GEN_MODEL_CAPS[genGetEffectiveModel()] || caps;
    const gif = _generateFormat === 'gif', svg = _generateFormat === 'svg';
    const generating = typeof currentMode !== 'undefined' && currentMode === 'generate';
    const show = (id, visible) => { const el=$(id); if(el) el.style.display=visible?'':'none'; };
    const value = (id, v) => { const el=$(id); if(el) el.value=String(v); };
    const google = genIsGoogle();
    for (const id of ['genPixelSizeSection','genQualitySection','genFormatSection','genBackgroundSection','genModerationSection']) show(id,generating&&!google);
    show('genGoogleSizeSection',generating&&google);
    show('genGoogleThinkingSection',generating&&google&&!!caps.thinkingLevels?.length);
    if(google && _generateGoogleAspect!=='auto' && !caps.aspectRatios.includes(_generateGoogleAspect)) _generateGoogleAspect='auto';
    value('genGoogleAspect',_generateGoogleAspect);value('genGoogleResolution',_generateGoogleResolution);value('genGoogleThinking',_generateGoogleThinking);
    if($('genGoogleAspect')) Array.from($('genGoogleAspect').options).forEach(option=>{option.disabled=google&&option.value!=='auto'&&!caps.aspectRatios.includes(option.value);});
    if($('genGoogleSizeHint')) $('genGoogleSizeHint').textContent=(_generateGoogleAspect==='auto'?'Auto aspect ratio':_generateGoogleAspect)+' · '+_generateGoogleResolution+' resolution. Google determines the exact pixel dimensions.';
    show('genComplexitySection', generating && caps.supportsComplexity);
    value('genComplexity',_generateComplexity);
    show('genAnimationSettings',gif); show('genSvgSettings',svg);
    show('genPreviewFormatNote',gif||svg);
    show('genCompression',['jpeg','webp'].includes(_generateFormat));
    value('genFrameCount',_generateFrameCount); value('genFrameDuration',_generateFrameDuration);
    value('genSvgModel',_generateSvgModel); value('genSvgEffort',_generateSvgEffort);
    if ($('genSvgEffort')) {
        $('genSvgEffort').disabled = !_generateSvgModel.trim();
        const modernAuthor = /^gpt-6(?:[.-]|$)/.test(_generateSvgModel.trim());
        Array.from($('genSvgEffort').options).forEach(option=>{option.disabled=modernAuthor&&['none','minimal'].includes(option.value);});
        if (modernAuthor&&['none','minimal'].includes(_generateSvgEffort)) { _generateSvgEffort='auto'; value('genSvgEffort','auto'); }
    }
    if ($('genAnimationDuration')) $('genAnimationDuration').textContent=(_generateFrameCount*_generateFrameDuration/1000).toFixed(2)+' second loop';
    const limit=genMaxCount();
    if (_generateCount > limit) _generateCount=limit;
    if ($('genCountSlider')) { $('genCountSlider').max=String(limit); $('genCountSlider').value=String(_generateCount); $('genCountSlider').disabled=limit===1; }
    document.querySelectorAll('#genCountQuick [data-count]').forEach(btn=>{btn.disabled=Number(btn.dataset.count)>limit;});
    document.querySelectorAll('[data-format]').forEach(btn=>{btn.disabled=!(caps.formats||['png','jpeg','webp']).includes(btn.dataset.format);btn.classList.toggle('disabled',btn.disabled);});
    document.querySelectorAll('[data-size]').forEach(btn=>{btn.disabled=gif&&btn.dataset.size!=='auto';});
    if ($('genCustomW')) $('genCustomW').disabled=gif;
    if ($('genCustomH')) $('genCustomH').disabled=gif;
    show('genGifSizeNote',gif);
    const transparent=document.querySelector('[data-bg="transparent"]');
    if (transparent) { transparent.disabled=!effective.supportsTransparent||!['png','webp'].includes(_generateFormat); transparent.classList.toggle('disabled',transparent.disabled); }
    const ref=_generateRefs.find(Boolean);
    if (_generateGuidance && ref?.id !== _generateGuidance.referenceId) _generateGuidance=null;
    value('genGuidanceType',_generateGuidanceType);
    const selector=$('genGuidanceType');
    if(selector) Array.from(selector.options).forEach(option=>{option.disabled=(option.value==='markup'&&!effective.supportsMarkup)||(option.value==='mask'&&(gif||google));});
    const activeGuidance=_generateGuidance?.type===_generateGuidanceType?_generateGuidance:null;
    show('genGuidanceEmpty',!ref);show('genGuidanceWorkspace',!!ref);
    show('genGuidanceUpload',!!ref);
    if($('genGuidanceDraw')) {
        $('genGuidanceDraw').textContent=activeGuidance?'Edit drawing':'Draw on image';
        $('genGuidanceDraw').disabled=!ref||_genGuidanceUploadPending||(!effective.supportsMarkup&&gif);
    }
    if($('genGuidanceClear')) $('genGuidanceClear').disabled=!_generateGuidance||_genGuidanceUploadPending;
    if($('genGuidanceReference')&&ref) $('genGuidanceReference').src=ref.url;
    if($('genGuidanceOverlay')) { $('genGuidanceOverlay').src=activeGuidance?.preview||''; $('genGuidanceOverlay').style.display=activeGuidance?.preview?'':'none'; $('genGuidanceOverlay').style.opacity=_generateGuidanceType==='mask'?'.5':'1'; }
    if($('genGuidancePreviewLabel')) $('genGuidancePreviewLabel').textContent=activeGuidance?(_generateGuidanceType==='mask'?'Edit area ready':'Markup ready'):'Draw on reference '+(_generateRefs.findIndex(Boolean)+1);
    document.querySelectorAll('.gen-ref-draw').forEach(button=>{button.style.display=Number(button.dataset.slot)===_generateRefs.findIndex(Boolean)?'':'none';});
    if($('genGuidanceFile')) $('genGuidanceFile').disabled=!ref||_genGuidanceUploadPending;
    if($('genGuidanceStatus')) $('genGuidanceStatus').textContent=_genGuidanceUploadPending?'Saving layer…':activeGuidance? 'Layer attached to your first reference.':ref?'Draw directly on this reference. Your original stays unchanged.':'Add a reference image first.';
    if(typeof genSyncCreateCountUi==='function') genSyncCreateCountUi();
}

function genUpdateGoogleSettings(){
    const caps=_GEN_MODEL_CAPS[_generateModel];
    if(!genIsGoogle())return;
    const aspect=$('genGoogleAspect')?.value,resolution=$('genGoogleResolution')?.value,thinking=$('genGoogleThinking')?.value;
    _generateGoogleAspect=aspect==='auto'||caps.aspectRatios.includes(aspect)?aspect:'auto';
    _generateGoogleResolution=['1K','2K','4K'].includes(resolution)?resolution:'1K';
    _generateGoogleThinking=caps.thinkingLevels.includes(thinking)?thinking:'auto';
    genSyncAdvancedControls();persistGenerateState();genUpdateCostLabel();
}

function genGoogleTokenCost(model,resolution,thinking,n,refCount){
    const pro=model==='gemini-3-pro-image';
    const image=(pro?{'1K':.134,'2K':.134,'4K':.24}:{'1K':.0336,'2K':.0504,'4K':.1134})[resolution]||0;
    const planning=pro ? .04 : thinking==='minimal' ? .002 : thinking==='high' ? .06 : .02;
    return Math.ceil(((image+planning+Math.max(0,refCount)*.01)*1.15/.0005)/5)*5*Math.max(1,n);
}
