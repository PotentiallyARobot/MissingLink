(() => {
  'use strict';
  const records = window.PROJECT_DATA;
  const $ = id => document.getElementById(id);
  const kinds = {new_venue:'New venue',new_tenant:'New tenant',renovation:'Renovation',equipment_upgrade:'Equipment upgrade',expansion:'Expansion'};
  const badgeClasses = {new_venue:'new',new_tenant:'tenant',equipment_upgrade:'upgrade',expansion:'expansion'};
  const state = {view:'all',query:'',kind:'all',sort:'latest'};
  let visible = [], toastTimer;
  const text = value => String(value ?? '');
  const escape = value => text(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const money = value => typeof value === 'number' ? new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(value) : 'Not reported';
  const date = value => value ? new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z')) : 'Not recorded';
  const safeUrl = value => { try {const url=new URL(value);return url.protocol==='https:' ? url.href : '#';} catch {return '#';} };
  const checked = row => row.sales_contact_status === 'contractor_public_route_verified';
  function badge(row) {return `<span class="badge ${badgeClasses[row.project_kind] || ''}">${escape(kinds[row.project_kind] || row.project_kind)}</span>`;}
  function toast(message) {$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{$('toast').hidden=true;},3500);}
  function render() {
    const q=state.query.trim().toLowerCase();
    visible=records.filter(row => (!q || [row.address,row.operator_named_in_permit,row.general_contractor_company,row.project_summary].join(' ').toLowerCase().includes(q))
      && (state.kind==='all' || row.project_kind===state.kind)
      && (state.view!=='recent' || (Number.isInteger(row.activity_age_days)&&row.activity_age_days<=60))
      && (state.view!=='contact' || checked(row)));
    visible.sort((a,b) => state.sort==='cost' ? (Number(b.reported_project_cost_usd)||0)-(Number(a.reported_project_cost_usd)||0)
      : state.sort==='address' ? a.address.localeCompare(b.address,undefined,{numeric:true})
      : b.latest_application_or_issue_date.localeCompare(a.latest_application_or_issue_date)||a.address.localeCompare(b.address));
    $('project-rows').innerHTML=visible.map(row=>`<tr><td><button type="button" class="project-name" data-project="${escape(row.permit_id)}">${escape(row.address)}</button><span class="project-subtitle">${escape(row.operator_named_in_permit || 'Operator identity unresolved')}</span></td><td>${badge(row)}</td><td class="date">${date(row.latest_application_or_issue_date)}</td><td class="numeric">${money(row.reported_project_cost_usd)}</td><td><span class="contact-status ${checked(row)?'checked':''}">${checked(row)?'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>Contact checked':row.general_contractor_company?'Company named':'Not enriched'}</span></td><td><button type="button" class="row-open" data-project="${escape(row.permit_id)}" aria-label="View ${escape(row.address)}">+</button></td></tr>`).join('');
    $('result-count').textContent=`${visible.length} ${visible.length===1?'project record':'project records'}${visible.length!==records.length?' of '+records.length:''}`;
    $('empty-state').hidden=visible.length!==0;
    document.querySelector('.table-wrap').hidden=visible.length===0;
    $('clear-filters').hidden=state.view==='all'&&!state.query&&state.kind==='all';
    $('download-view').disabled=visible.length===0;
    document.querySelectorAll('[data-view]').forEach(button=>{const active=button.dataset.view===state.view;button.classList.toggle('selected',active);button.setAttribute('aria-pressed',String(active));});
  }
  function reset() {Object.assign(state,{view:'all',query:'',kind:'all',sort:'latest'});$('search').value='';$('kind').value='all';$('sort').value='latest';render();}
  function csvCell(value) {let s=text(value);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
  function downloadRows(rows,name) {
    const fields=Object.keys(records[0]);
    const content='\uFEFF'+[fields.map(csvCell).join(','),...rows.map(row=>fields.map(field=>csvCell(row[field])).join(','))].join('\r\n');
    const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    toast(`Downloaded ${rows.length} ${rows.length===1?'record':'records'}.`);
  }
  function showProject(id) {
    const row=records.find(record=>record.permit_id===id);if(!row)return;
    const identity=row.matched_license_business?'Current same-name license matched':row.operator_named_in_permit?'Name appears in permit; license not matched':'No operator identity established';
    const warnings=['Opening date, buying authority, and unfilled supplier orders are unverified.'];
    if(row.revision_mentioned)warnings.push('This description mentions a revision.');
    if(row.co_located_permit_ids)warnings.push('Another sampled permit shares this address; records may be related.');
    const email=row.contractor_public_email.split(' | ')[0];
    const phone=row.contractor_public_phone.split(' | ')[0];
    $('project-detail').innerHTML=`<div class="detail-badge-row">${badge(row)}${checked(row)?'<span class="badge new">Public contact checked</span>':''}</div>
      <h2 id="detail-title" class="detail-heading">${escape(row.address)}</h2><p class="detail-location">Chicago, Illinois · Permit ${escape(row.permit_number)}</p>
      <p class="detail-summary">${escape(row.project_summary)}</p>
      <div class="detail-metrics"><div><span>Reported project cost</span><strong>${money(row.reported_project_cost_usd)}</strong><small>Whole project, not equipment spend</small></div><div><span>Permit issued</span><strong>${date(row.issue_date)}</strong><small>Applied ${date(row.application_date)}</small></div></div>
      <section class="detail-section"><h3>The scope, in the source’s words</h3><blockquote class="evidence-block">${escape(row.scope_evidence_quote)}</blockquote><a class="detail-source" href="${safeUrl(row.source_url)}" target="_blank" rel="noopener noreferrer">View city permit record</a></section>
      <section class="detail-section"><h3>Restaurant operator</h3><strong>${escape(row.operator_named_in_permit || 'Unknown')}</strong><br><span class="detail-status">${identity}</span>${row.operator_evidence_quote?`<p>${escape(row.operator_evidence_quote)}</p>`:''}${row.matched_license_source_urls?`<a class="detail-source" href="${safeUrl(row.matched_license_source_urls.split(' | ')[0])}" target="_blank" rel="noopener noreferrer">View matched license</a>`:''}</section>
      <section class="detail-section"><h3>General contractor</h3><strong>${escape(row.general_contractor_company||'No company retained in this sample')}</strong>${checked(row)?`<div class="contact-links"><a href="mailto:${encodeURIComponent(email)}">${escape(email)}</a><a href="tel:${phone.replace(/[^+0-9]/g,'')}">${escape(phone)}</a></div><a class="detail-source" href="${safeUrl(row.contractor_contact_source_urls.split(' | ')[0])}" target="_blank" rel="noopener noreferrer">Official company contact page</a><p>Public company contact checked ${date(row.contractor_contact_checked_on)}. The project’s purchasing decision-maker has not been verified.</p>`:'<p>No public email or phone has been verified for this record. The named company is a project participant, not an established restaurant operator.</p>'}</section>
      <div class="detail-warning">${escape(warnings.join(' '))}</div>
      <div class="detail-actions"><button type="button" class="button primary" id="download-record">Download record</button><a class="button" href="${safeUrl(row.source_url)}" target="_blank" rel="noopener noreferrer">Open source</a></div>`;
    $('download-record').addEventListener('click',()=>downloadRows([row],`chicago-project-${row.permit_number}.csv`));
    const dialog=$('project-dialog');if(!dialog.open)dialog.showModal();dialog.scrollTop=0;
    history.replaceState(null,'',`#project-${encodeURIComponent(id)}`);
  }
  function showAbout(source=false) {const dialog=$('about-dialog');if(!dialog.open)dialog.showModal();dialog.scrollTop=0;if(source)$('city-notice').scrollIntoView({block:'start'});}
  $('search').addEventListener('input',event=>{state.query=event.target.value;render();});
  $('kind').addEventListener('change',event=>{state.kind=event.target.value;render();});
  $('sort').addEventListener('change',event=>{state.sort=event.target.value;render();});
  document.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>{state.view=button.dataset.view;render();}));
  $('clear-filters').addEventListener('click',reset);$('empty-reset').addEventListener('click',reset);
  $('project-rows').addEventListener('click',event=>{const button=event.target.closest('[data-project]');if(button)showProject(button.dataset.project);});
  $('download-view').addEventListener('click',()=>downloadRows(visible,'chicago-restaurant-projects.csv'));
  ['methodology-nav','methodology-intro','methodology-footer'].forEach(id=>$(id).addEventListener('click',()=>showAbout()));
  $('source-notice').addEventListener('click',()=>showAbout(true));
  document.querySelector('.close-project').addEventListener('click',()=>$('project-dialog').close());
  document.querySelector('.close-about').addEventListener('click',()=>$('about-dialog').close());
  for(const dialog of [$('project-dialog'),$('about-dialog')])dialog.addEventListener('click',event=>{if(event.target===dialog){const box=dialog.getBoundingClientRect();if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)dialog.close();}});
  $('project-dialog').addEventListener('close',()=>{if(location.hash.startsWith('#project-'))history.replaceState(null,'','#projects');});
  window.addEventListener('hashchange',()=>{
    if(location.hash.startsWith('#project-'))showProject(decodeURIComponent(location.hash.slice(9)));
    else if($('project-dialog').open)$('project-dialog').close();
  });
  render();
  if(location.hash.startsWith('#project-'))showProject(decodeURIComponent(location.hash.slice(9)));
})();
