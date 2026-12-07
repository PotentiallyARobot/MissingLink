// Create submissions keep a private copy of their inputs. The form is only
// locked for preflight; network requests and polling run independently.
const _createRequests = new Map();
let _latestCreateJobId = null;
let _lastCreateClick = { key: '', at: 0 };

function genOwnsCreateJob(id){ return _createRequests.has(id); }
function genCreateActiveCount(){
    return typeof myJobs === 'undefined' ? 0 : myJobs.filter(j =>
        j._createRequest && ['queued','waiting','running'].includes(j.status)).length;
}
function genCanPresentCreateJob(id){
    return _latestCreateJobId === id && currentMode === 'generate' &&
        (!window._stageView || window._stageView === 'studio') && !_activeBatch;
}
function genCaptureCreateRequest(){
    const advanced = JSON.parse(JSON.stringify(genGetAdvancedPayload()));
    return {
        accountId: _user.id,
        prompt: ($('generatePrompt')?.value || '').trim(),
        refs: _generateRefs.map(ref => ref ? { ...ref } : null),
        model: genGetEffectiveModel(), size: genGetEffectiveSize(),
        quality: _generateQuality, format: _generateFormat, count: _generateCount,
        compression: _generateCompression, background: _generateBackground,
        moderation: _generateModeration === 'low' && canUseLowModerationUi() ? 'low' : 'auto',
        advanced,
        guidanceReferenceId: advanced.guidance_image_id ? _generateRefs.find(Boolean)?.id : null,
        pricing: { format: _generateFormat, frameCount: _generateFrameCount,
            googleResolution:_generateGoogleResolution, googleThinking:_generateGoogleThinking,
            maxCount: genMaxCount(), guidance: !!advanced.guidance_image_id },
    };
}
function genCreatePayload(request, jobId){
    const payload = {
        prompt: request.prompt, source: 'create', model: request.model,
        n: request.count, size: request.size, quality: request.quality,
        output_format: request.format,
        output_compression: ['jpeg','webp'].includes(request.format) ? request.compression : null,
        ...request.advanced, background: request.background, moderation: request.moderation,
    };
    const refIds = request.refs.filter(Boolean).map(ref => ref.id);
    if (refIds.length) payload.reference_image_ids = refIds;
    if (jobId) {
        payload.job_id = jobId;
        payload.telemetry = window.mlActivityContext ? window.mlActivityContext() : null;
    }
    return payload;
}
function genCreateEstimate(request){
    return genRequestTokenCost(request.size, request.quality, request.model,
        request.count, request.refs.filter(Boolean).length, request.pricing);
}
function genDropMissingCreateRefs(request, missing){
    const missingIds = new Set(missing);
    let dropped = 0, changedUi = false;
    request.refs = request.refs.map((ref, i) => {
        if (!ref || !missingIds.has(ref.id)) return ref;
        dropped++;
        // Never erase a replacement the user selected while preflight ran.
        if (_generateRefs[i]?.id === ref.id) {
            _generateRefs[i] = null;
            renderGenSlot(i);
            changedUi = true;
        }
        return null;
    });
    if (changedUi) { genUpdateCounter(); persistGenerateState(); }
    if (request.guidanceReferenceId && request.refs.find(Boolean)?.id !== request.guidanceReferenceId) {
        throw new Error('The reference for your drawing is no longer available. Add the reference again before creating.');
    }
    return dropped;
}
function genCreateSameAccount(request){ return _user && _user.id === request.accountId; }

async function genSubmitCreateJob(){
    if (_createSubmitBusy) return;
    _createSubmitBusy = true;
    let ownsLock = true;
    const button = $('btnGenerateMode');
    const release = () => {
        if (!ownsLock) return;
        ownsLock = false;
        _createSubmitBusy = false;
        if (button) button.disabled = false;
        genSyncCreateCountUi();
    };
    if (button) { button.disabled = true; button.textContent = '⏳ PREPARING…'; }
    const rejected = (reason, meta) => {
        if (window.mlTrackActivity) window.mlTrackActivity('create_preflight_rejected', { action:reason, meta:meta || {} });
    };
    try {
        if (!_user) { requireLogin(); return; }
        if (_generateSize === 'custom' && _generateFormat !== 'gif') genCommitCustomSize();
        const settingsError = genValidateAdvancedSettings();
        if (settingsError) { showNotif(settingsError, 'error'); return; }
        const request = genCaptureCreateRequest();
        if (!request.prompt) { rejected('missing_prompt'); showNotif('Write a prompt describing what you want to generate.', 'error'); return; }
        // Absorb a physical double-click, while allowing changed prompts or
        // settings immediately and intentional repeat jobs after this window.
        const clickKey = JSON.stringify(genCreatePayload(request));
        if (_lastCreateClick.key === clickKey && Date.now() - _lastCreateClick.at < 600) return;
        if (window.mlTrackActivity) window.mlTrackActivity('create_intent', { action: 'start' });
        const active = () => myJobs.filter(j => ['queued','waiting','running'].includes(j.status)).length;
        if (active() >= 12) { rejected('queue_full', {active:active(),max:12}); showNotif('Queue full (12/12). Wait for a slot to free up.', 'error'); return; }
        const canAfford = () => {
            const estimate = genCreateEstimate(request);
            if (_user.tokens >= estimate) return true;
            rejected('insufficient_tokens', {need:estimate,tokens:_user.tokens});
            showNotif(`This generation needs ~${estimate} tokens. You have ${_user.tokens}.`, 'error');
            showBuyModal();
            return false;
        };
        if (!canAfford()) return;
        if (await _checkNsfwBeforeCreate(request.prompt, request.refs)) { rejected('adult_content_route'); return; }
        if (!genCreateSameAccount(request)) return;
        const refIds = request.refs.filter(Boolean).map(ref => ref.id);
        if (refIds.length) {
            let ownership;
            try {
                const response = await fetchT(`${API}/api/studio/uploads/check-ownership`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ids: refIds }),
                }, 5000);
                ownership = await response.json();
            } catch { /* The generation endpoint validates again. */ }
            if (!genCreateSameAccount(request)) return;
            if (ownership?.ok && Array.isArray(ownership.missing) && ownership.missing.length) {
                const count = genDropMissingCreateRefs(request, ownership.missing);
                if (count) showNotif(`Cleaned up ${count} old reference${count === 1 ? '' : 's'}. Continuing…`, 'info');
            }
        }
        if (!genCreateSameAccount(request)) return;
        if (!canAfford()) return;
        if (active() >= 12) { rejected('queue_full', {active:active(),max:12}); showNotif('Queue full (12/12). Wait for a slot to free up.', 'error'); return; }
        const fingerprint = _createRequestFingerprint(request.prompt, request.refs.filter(Boolean).map(r => r.id), request.model);
        if (fingerprint === _lastCreateBlockedFingerprint) {
            rejected('unchanged_blocked_retry');
            showNotif('This request was just blocked. Change the prompt or reference images before retrying.', 'error');
            return;
        }
        if (request.refs.filter(Boolean).length > 1 && _GEN_MODEL_CAPS[request.model]?.supportsMultiRef === false) {
            showNotif(`${request.model} accepts only one reference image. Remove extra references or choose another model.`, 'error');
            return;
        }
        _lastCreateClick = { key: clickKey, at: Date.now() };
        // genRunCreateJob reserves a queue entry and starts the request before
        // its first await. Only then unlock; completion must never unlock a
        // different submission that is still preparing.
        const task = genRunCreateJob(request);
        release();
        await task;
    } catch (error) {
        showNotif(error?.message || 'Could not prepare this generation.', 'error');
    } finally { release(); }
}

function genCreateTimeout(request){
    if (genIsGoogle(request.model)) return 420_000;
    if (['gif','svg'].includes(request.format)) return 1_260_000;
    const high = ['high','xhigh','max'].includes(request.quality);
    return request.refs.some(Boolean) ? (high ? 510_000 : 270_000) : (high ? 390_000 : 150_000);
}
function genWaitCreatePoll(signal){
    return new Promise((resolve, reject) => {
        const cancel = () => { clearTimeout(timer); reject(new DOMException('Cancelled', 'AbortError')); };
        const timer = setTimeout(() => { signal.removeEventListener('abort', cancel); resolve(); }, 3000);
        if (signal.aborted) cancel(); else signal.addEventListener('abort', cancel, { once: true });
    });
}
async function genReadCreateResult(response, request, signal){
    let data = await response.json();
    if (data.ok && data.job_id) {
        const deadline = Date.now() + genCreateTimeout(request) + 30000;
        while (!['done','error','cancelled'].includes(data.status)) {
            if (Date.now() >= deadline) throw new Error('image_gen_timeout');
            await genWaitCreatePoll(signal);
            try {
                const poll = await fetchT(`${API}/api/studio/job/${data.job_id}`, null, 10000, signal);
                const latest = await poll.json();
                if (latest.ok) data = { ...latest, job_id: data.job_id };
            } catch (error) { if (signal.aborted) throw error; }
        }
        if (data.status === 'cancelled') throw new DOMException('Cancelled', 'AbortError');
        if (data.status === 'error') return { ok: false, error: data.error || 'image_gen_failed' };
        const result = data.result || {};
        return { ...data, images: Array.isArray(result.images) && result.images.length ? result.images :
            result.url ? [{ id: result.upload_id, url: result.url, w: result.w, h: result.h }] : [] };
    }
    return data;
}

function genRestoreCreateStage(id){
    if (!genCanPresentCreateJob(id)) return;
    $('genStageOverlay')?.classList.remove('active');
    const image = $('outImg'), placeholder = $('outPh');
    const hasImage = !!(image?.src && !image.src.endsWith('#'));
    if (image) image.style.display = hasImage ? '' : 'none';
    if (placeholder) placeholder.style.display = hasImage ? 'none' : '';
    if ($('resultBar')) $('resultBar').style.display = hasImage ? 'flex' : 'none';
    if (!hasImage && typeof _refreshOutputPlaceholder === 'function') _refreshOutputPlaceholder();
}
async function genRunCreateJob(request){
    const id = 'agen_' + crypto.randomUUID().replaceAll('-', '').slice(0, 24);
    const controller = new AbortController();
    const started = Date.now();
    const baseSeconds = ({ low:25, medium:50, high:90, xhigh:150, max:210, auto:70 })[request.quality] || 60;
    const job = { id, status:'running', mode:'agent_gen', stage:'agent_generating',
        thumb:request.refs.find(Boolean)?.url || null, result:null, submittedAt:started, startedAt:started,
        agentEstimateSec:Math.round(baseSeconds * (request.refs.some(Boolean) ? 1.7 : 1)),
        refCount:request.refs.filter(Boolean).length, agentPrompt:request.prompt,
        _abort:controller, _createRequest:request };
    _createRequests.set(id, job);
    myJobs.unshift(job);
    _latestCreateJobId = id;
    if (currentMode === 'generate') {
        if (typeof _switchToStudioForOutput === 'function') _switchToStudioForOutput();
        _batchInputs = []; _batchFocusedId = null; renderBatchInputs();
        if ($('outImg')) $('outImg').style.display = 'none';
        if ($('outPh')) { $('outPh').style.display = ''; $('outPh').textContent = 'Generating…'; }
        $('genStageOverlay')?.classList.add('active');
        if ($('resultBar')) $('resultBar').style.display = 'none';
    }
    renderQueue();
    try {
        let data;
        for (let attempt = 0; attempt < 2; attempt++) {
            if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
            const payload = genCreatePayload(request, id);
            if (window.mlTrackActivity) window.mlTrackActivity('create_submitted', {
                action:'submit', meta:{ estimated_tokens:genCreateEstimate(request), refs:job.refCount, count:request.count, quality:request.quality }
            });
            const response = await fetchT(`${API}/api/studio/agent-image-gen`, {
                method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(payload),
            }, genCreateTimeout(request), controller.signal);
            data = await genReadCreateResult(response, request, controller.signal);
            if (!genCreateSameAccount(request)) return;
            if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
            if (!attempt && !data.ok && data.error === 'reference_not_owned' && Array.isArray(data.missing) && data.missing.length) {
                const count = genDropMissingCreateRefs(request, data.missing);
                job.refCount = request.refs.filter(Boolean).length;
                showNotif(`Cleaned up ${count} old reference${count === 1 ? '' : 's'} and retrying…`, 'info');
                continue; // Same intent/idempotency key; never read the live form.
            }
            break;
        }
        if (!data.ok) {
            if (_isCreateSafetyError(data.error || data.detail)) {
                _lastCreateBlockedFingerprint = _createRequestFingerprint(request.prompt, request.refs.filter(Boolean).map(r => r.id), request.model);
                if (window.mlTrackActivity) window.mlTrackActivity('create_blocked', {action:'safety',meta:{code:String(data.error || data.detail).slice(0,80)}});
            }
            throw new Error(friendlyGenError(data.error || data.detail || 'image_gen_failed'));
        }
        const images = Array.isArray(data.images) ? data.images : [];
        if (!images.length) throw new Error('no_image_returned');
        if (images.length < request.count) showNotif(`Created ${images.length} of ${request.count} images. Unavailable variants were refunded.`, 'info');
        const image = images[0], elapsed = Math.round((Date.now() - started) / 1000);
        job.status = 'done'; job.finishedAt = Date.now();
        job.result = { ...image, images, upload_id:image.id, prompt:request.prompt, quality:request.quality, elapsed };
        if (genCanPresentCreateJob(id)) {
            $('genStageOverlay')?.classList.remove('active');
            showResult({ ...job.result, id:image.id, is_public:0, mode:'generate', isCreate:true });
        } else {
            showNotif('Create finished. Your images are in History.', 'success');
        }
        const fingerprint = _createRequestFingerprint(request.prompt, request.refs.filter(Boolean).map(r => r.id), request.model);
        if (_lastCreateBlockedFingerprint === fingerprint) _lastCreateBlockedFingerprint = '';
        if (window.mlTrackActivity) window.mlTrackActivity('create_success', { action:'result', meta:{elapsed_s:elapsed,refs:job.refCount,count:images.length} });
        mlTrackFirstSuccessfulOutput({ surface:'create', elapsed_s:elapsed, output_count:images.length });
        if (typeof syncHistory === 'function') syncHistory().catch(() => {});
    } catch (error) {
        const cancelled = controller.signal.aborted || error?.name === 'AbortError';
        job.status = cancelled ? 'cancelled' : 'error';
        job.error = error?.message || 'failed'; job.finishedAt = Date.now();
        if (genCreateSameAccount(request)) {
            genRestoreCreateStage(id);
            if (!cancelled) {
                if (window.mlTrackActivity) window.mlTrackActivity('create_failed', { action:job.error.startsWith('Blocked by the safety filter') ? 'safety' : 'technical',meta:{message:String(job.error).slice(0,160)} });
                showNotif(job.error.startsWith('Blocked by the safety filter') ? job.error : 'Generation failed: ' + job.error, 'error');
            }
        }
    } finally {
        _createRequests.delete(id);
        renderQueue();
        if (genCreateSameAccount(request) && typeof checkAuth === 'function') checkAuth().catch(() => {});
    }
}
