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

function genMaxCount(){ return ['gif', 'svg'].includes(_generateFormat) ? 1 : 4; }
function genAdvancedState(){
    return { complexity: _generateComplexity, frameCount: _generateFrameCount,
        frameDuration: _generateFrameDuration, svgModel: _generateSvgModel, svgEffort: _generateSvgEffort,
        guidanceType: _generateGuidanceType, guidance: _generateGuidance };
}
function genRestoreAdvancedState(d){
    _generateComplexity = ['auto','low','medium','high'].includes(d.complexity) ? d.complexity : 'auto';
    _generateFrameCount = genBoundNumber(d.frameCount, 9, 2, 16);
    _generateFrameDuration = Math.round(genBoundNumber(d.frameDuration, 200, 20, 2000) / 10) * 10;
    _generateSvgModel = typeof d.svgModel === 'string' ? d.svgModel.slice(0, 100) : '';
    _generateSvgEffort = ['auto','none','minimal','low','medium','high','xhigh','max'].includes(d.svgEffort) ? d.svgEffort : 'auto';
    _generateGuidanceType = ['none','markup','mask'].includes(d.guidanceType) ? d.guidanceType : 'none';
    _generateGuidance = d.guidance && typeof d.guidance.id === 'string' && typeof d.guidance.referenceId === 'string' ? d.guidance : null;
}
function genBoundNumber(value, fallback, min, max){
    if (value === null || value === undefined || value === '') return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}
function genGetAdvancedPayload(){
    const caps = _GEN_MODEL_CAPS[genGetEffectiveModel()] || {};
    const result = {};
    if (caps.supportsComplexity && _generateComplexity !== 'auto') result.complexity = _generateComplexity;
    if (_generateFormat === 'gif') {
        result.frame_count = _generateFrameCount;
        result.frame_duration_ms = _generateFrameDuration;
    }
    if (_generateFormat === 'svg' && _generateSvgModel.trim()) {
        result.svg = { model: _generateSvgModel.trim() };
        if (_generateSvgEffort !== 'auto') result.svg.reasoning = { effort: _generateSvgEffort };
    }
    if (_generateGuidanceType !== 'none' && _generateGuidance && _generateRefs.some(Boolean)) {
        result.guidance_type = _generateGuidanceType;
        result.guidance_image_id = _generateGuidance.id;
    }
    return result;
}
function genValidateAdvancedSettings(){
    if (_genGuidanceUploadPending) return 'Wait for the edit guidance image to finish uploading.';
    if (_generateFormat === 'svg' && _generateSvgModel && !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(_generateSvgModel.trim())) return 'Enter a valid SVG author model, or leave it blank for the default.';
    if (_generateGuidanceType !== 'none') {
        const ref = _generateRefs.find(Boolean);
        if (!ref) return 'Add a reference image before using edit guidance.';
        if (!_generateGuidance || _generateGuidance.referenceId !== ref.id) return 'Upload a transparent PNG guidance layer for the first reference image.';
        if (_generateFormat === 'gif' && _generateGuidanceType === 'mask') return 'GIF output supports markup guidance, but not masks.';
        if (_generateGuidanceType === 'markup' && !_GEN_MODEL_CAPS[genGetEffectiveModel()]?.supportsMarkup) return 'Choose Sunburst or Flare to use markup guidance.';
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
    _generateGuidanceType = ['none','markup','mask'].includes(value) ? value : 'none';
    genSyncAdvancedControls(); persistGenerateState(); genUpdateCostLabel();
}
function genClearGuidance(){
    _generateGuidance = null;
    const input = $('genGuidanceFile'); if (input) input.value = '';
    genSyncAdvancedControls(); persistGenerateState(); genUpdateCostLabel();
}
async function genUploadGuidance(input){
    const file = input.files?.[0], ref = _generateRefs.find(Boolean);
    if (!file) return;
    if (!_user) { requireLogin(); input.value = ''; return; }
    if (!ref) { showNotif('Add the first reference image before uploading guidance.', 'error'); input.value = ''; return; }
    if (file.type !== 'image/png' || file.size > 50 * 1024 * 1024) { showNotif('Choose a transparent PNG under 50 MB.', 'error'); input.value = ''; return; }
    _genGuidanceUploadPending = true;
    genSyncAdvancedControls();
    try {
        const bitmap = await createImageBitmap(file);
        try {
            if (bitmap.width * bitmap.height > 16777216) throw new Error('Guidance must contain no more than 16 megapixels.');
            if (ref.w && ref.h && (bitmap.width !== ref.w || bitmap.height !== ref.h)) throw new Error('Guidance must match the first reference image’s width and height.');
            const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
            const context = canvas.getContext('2d'); context.drawImage(bitmap,0,0);
            const rgba = context.getImageData(0,0,canvas.width,canvas.height).data;
            let transparent = false;
            for (let i=3;i<rgba.length;i+=4) if (rgba[i] < 255) { transparent = true; break; }
            if (!transparent) throw new Error('Use a PNG with transparent pixels; keep the guidance separate from the reference image.');
        } finally { bitmap.close(); }
        const data = new FormData(); data.append('image',file); await attachScreenCopy(data,file);
        const response = await fetchT(`${API}/api/studio/upload`, { method:'POST',body:data }, 30000);
        const uploaded = await response.json();
        if (!response.ok || !uploaded.id || uploaded.error) throw new Error(friendlyGenError(uploaded.error || 'upload_failed'));
        if (_generateRefs.find(Boolean)?.id !== ref.id) throw new Error('The first reference changed. Upload guidance for the current reference.');
        _generateGuidance = { id:uploaded.id, referenceId:ref.id, name:file.name };
    } catch (error) { showNotif(error.message || 'Guidance upload failed.', 'error'); }
    finally { _genGuidanceUploadPending = false; input.value = ''; genSyncAdvancedControls(); persistGenerateState(); genUpdateCostLabel(); }
}
function genSyncAdvancedControls(){
    const caps = _GEN_MODEL_CAPS[_generateModel] || {};
    const effective = _GEN_MODEL_CAPS[genGetEffectiveModel()] || caps;
    const gif = _generateFormat === 'gif', svg = _generateFormat === 'svg';
    const generating = typeof currentMode !== 'undefined' && currentMode === 'generate';
    const show = (id, visible) => { const el=$(id); if(el) el.style.display=visible?'':'none'; };
    const value = (id, v) => { const el=$(id); if(el) el.value=String(v); };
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
    if(selector) Array.from(selector.options).forEach(option=>{option.disabled=(option.value==='markup'&&!effective.supportsMarkup)||(option.value==='mask'&&gif);});
    show('genGuidanceUpload',_generateGuidanceType!=='none');
    if($('genGuidanceFile')) $('genGuidanceFile').disabled=!ref||_genGuidanceUploadPending;
    if($('genGuidanceStatus')) $('genGuidanceStatus').textContent=_genGuidanceUploadPending?'Uploading…':_generateGuidance? _generateGuidance.name : ref?'No guidance layer selected.':'Add a reference image first.';
    if(typeof genSyncCreateCountUi==='function') genSyncCreateCountUi();
}
