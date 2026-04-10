// DOM Elements
const dropZone       = document.getElementById('dropZone');
const fileInput      = document.getElementById('fileInput');
const uploadBtn      = document.getElementById('uploadBtn');
const resultsContainer = document.getElementById('resultsContainer');
const chatContainer  = document.getElementById('chatContainer');
const queryInput     = document.getElementById('queryInput');
const sendBtn        = document.getElementById('sendBtn');
const loadingIndicator = document.getElementById('loading');
const headerStatus   = document.getElementById('headerStatus');
const docLibrary     = document.getElementById('docLibrary');
const chatSubtitle   = document.getElementById('chatSubtitle');

let selectedFiles = [];
let activeContractId = null;

// Initialization
document.addEventListener('DOMContentLoaded', () => {
    setupDragAndDrop();
    setupEventListeners();
    loadDocLibrary();
});

function setupEventListeners() {
    dropZone.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) handleFileSelection(Array.from(e.target.files));
    });

    uploadBtn.addEventListener('click', uploadDocument);
    sendBtn.addEventListener('click', sendQuery);
    queryInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') sendQuery(); });

    document.querySelectorAll('.query-chip').forEach(chip => {
        chip.addEventListener('click', () => {
            queryInput.value = chip.innerText.replace(/"/g, '');
            sendQuery();
        });
    });

    const librarySearchInput = document.getElementById('librarySearchInput');
    if (librarySearchInput) {
        let debounceTimer;
        librarySearchInput.addEventListener('input', (e) => {
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => {
                loadDocLibrary(e.target.value);
            }, 300);
        });
    }
}

function setupDragAndDrop() {
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(ev =>
        dropZone.addEventListener(ev, e => { e.preventDefault(); e.stopPropagation(); }, false)
    );
    ['dragenter', 'dragover'].forEach(ev =>
        dropZone.addEventListener(ev, () => dropZone.classList.add('drag-over'), false)
    );
    ['dragleave', 'drop'].forEach(ev =>
        dropZone.addEventListener(ev, () => dropZone.classList.remove('drag-over'), false)
    );
    dropZone.addEventListener('drop', (e) => {
        const files = Array.from(e.dataTransfer.files).filter(f => f.type === 'application/pdf');
        if (files.length > 0) handleFileSelection(files);
        else alert('Please upload PDF files.');
    });
}

function handleFileSelection(files) {
    selectedFiles = Array.isArray(files) ? files : [files];
    const totalSize = selectedFiles.reduce((acc, f) => acc + f.size, 0);
    document.getElementById('fileInfo').innerHTML =
        `<strong>Selected:</strong> ${selectedFiles.length} file(s) (${(totalSize / 1024 / 1024).toFixed(2)} MB)`;
    uploadBtn.disabled = false;
    dropZone.style.borderColor = 'var(--primary)';
}

// --- Document Library ---

async function loadDocLibrary(query = '') {
    try {
        const url = query ? `/contracts/?q=${encodeURIComponent(query)}` : '/contracts/';
        const res = await fetch(url);
        const data = await res.json();
        renderDocLibrary(data.contracts, data.active_id);
        if (data.active_id) activeContractId = data.active_id;
    } catch (_) {}
}

function renderDocLibrary(contracts, activeId) {
    if (!contracts || contracts.length === 0) {
        docLibrary.innerHTML = `
            <div class="library-empty">
                <i data-lucide="folder-open"></i>
                <p>No documents found</p>
            </div>`;
        lucide.createIcons();
        return;
    }

    docLibrary.innerHTML = '';

    const allIsActive = activeId === 'all';
    const allItem = document.createElement('div');
    allItem.className = `doc-item${allIsActive ? ' active' : ''}`;
    allItem.dataset.id = 'all';
    allItem.innerHTML = `
        <div class="doc-icon" style="background: var(--primary); color: white;"><i data-lucide="layers"></i></div>
        <div class="doc-meta">
            <div class="doc-name">All Uploaded Documents</div>
            <div class="doc-type">${contracts.length} file(s) available</div>
        </div>
        <div class="doc-actions">
            ${allIsActive ? '<span class="doc-active-badge">Active</span>' : `<button class="doc-select-btn" onclick="selectContract('all')" title="Query all documents"><i data-lucide="mouse-pointer-2"></i></button>`}
        </div>
    `;
    docLibrary.appendChild(allItem);

    contracts.forEach(c => {
        const isActive = c.id === activeId;
        const dateStr = new Date(c.uploaded_at + 'Z').toLocaleString();
        const item = document.createElement('div');
        item.className = `doc-item${isActive ? ' active' : ''}`;
        item.dataset.id = c.id;
        item.innerHTML = `
            <div class="doc-icon"><i data-lucide="file-text"></i></div>
            <div class="doc-meta">
                <div class="doc-name" style="font-weight: 500; font-size: 0.95rem;">${c.filename}</div>
            </div>
            <div class="doc-actions">
                ${isActive ? '<span class="doc-active-badge">Active</span>' : `<button class="doc-select-btn" onclick="selectContract('${c.id}')"><i data-lucide="mouse-pointer-2"></i></button>`}
                <button class="doc-delete-btn" onclick="deleteContract('${c.id}')"><i data-lucide="trash-2"></i></button>
            </div>
        `;
        docLibrary.appendChild(item);
    });
    lucide.createIcons();
}

async function selectContract(contractId) {
    try {
        const res = await fetch(`/contracts/${contractId}/select`, { method: 'POST' });
        const data = await res.json();
        if (res.ok) {
            activeContractId = data.active_id;
            
            if (activeContractId === 'all') {
                updateStatus('Global Chat Mode Active', '#8b5cf6');
                resultsContainer.innerHTML = `<div class="empty-state"><i data-lucide="layers"></i><p>Chat is now operating across all uploaded documents.</p></div>`;
                chatContainer.innerHTML = '';
                addChatMessage('ai', `I am now ready to answer questions across all uploaded documents. Ask away!`);
                updateChatSubtitle('All Documents');
            } else {
                renderResults(data.structured_data);
                updateStatus('Contract Switched', '#6366f1');
                chatContainer.innerHTML = '';
                addChatMessage('ai', `Switched to contract: ${contractId}. Ask me anything about it.`);
                updateChatSubtitle(contractId);
            }
            await loadDocLibrary();
        }
    } catch (e) {
        console.error('Select contract error:', e);
    }
}

async function deleteContract(contractId) {
    if (!confirm(`Delete contract "${contractId}"?`)) return;
    try {
        const res = await fetch(`/contracts/${contractId}`, { method: 'DELETE' });
        const data = await res.json();
        if (res.ok) {
            activeContractId = data.active_id;
            if (activeContractId === 'all') {
                updateStatus('Contract Deleted', '#f59e0b');
                // Keep the global chat view
            } else if (data.structured_data) {
                renderResults(data.structured_data);
                updateStatus('Contract Deleted — Showing Previous', '#f59e0b');
            } else {
                resultsContainer.innerHTML = `<div class="empty-state"><i data-lucide="search"></i><p>No documents remaining.</p></div>`;
                updateStatus('No Documents', '#94a3b8');
                activeContractId = null;
                lucide.createIcons();
            }
            await loadDocLibrary();
        }
    } catch (e) {
        console.error('Delete contract error:', e);
    }
}

function updateChatSubtitle(contractId) {
    if (chatSubtitle) chatSubtitle.textContent = `Asking questions across all uploaded documents.`;
}

async function uploadDocument() {
    if (!selectedFiles || selectedFiles.length === 0) return;

    setLoading(true);
    resultsContainer.innerHTML = '';
    
    let successCount = 0;

    for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        updateStatus(`Processing ${i + 1} of ${selectedFiles.length}...`, '#f59e0b');

        const formData = new FormData();
        formData.append('file', file);

        try {
            const response = await fetch('/upload/', { method: 'POST', body: formData });
            const result = await response.json();

            if (response.ok) {
                successCount++;
                activeContractId = result.contract_id;
                
                // Render results for each successfully processed file
                const isFirst = (i === 0);
                renderResults(result.structured_data, file.name, isFirst);
                updateChatSubtitle(result.contract_id);
            } else {
                console.error(`Error processing ${file.name}:`, result.detail);
            }
        } catch (error) {
            console.error(`Upload error for ${file.name}:`, error);
        }
    }

    if (successCount > 0) {
        updateStatus(`Analysis Complete (${successCount} processed)`, '#10b981');
        addChatMessage('ai', `✅ Processed ${successCount} document(s)! Ask me anything about the active contract.`);
        await loadDocLibrary();
    } else {
        updateStatus('Error Processing', '#ef4444');
        resultsContainer.innerHTML = `<div class="empty-state">Failed to process selected documents.</div>`;
    }

    setLoading(false);
}


let currentTarget = resultsContainer;

function renderResults(data, filename = null, clearContainer = true) {
    if (clearContainer) resultsContainer.innerHTML = '';

    const wrapper = document.createElement('div');
    wrapper.className = 'contract-analysis-group';
    
    let contentContainer = wrapper;

    if (filename) {
        const isOpen = clearContainer; // keep the first one open by default
        
        const header = document.createElement('div');
        header.className = 'file-name-banner';
        header.style.cursor = 'pointer';
        header.style.justifyContent = 'space-between';
        
        header.innerHTML = `
            <div style="display:flex; align-items:center; gap:0.5rem;">
                <i data-lucide="file-text"></i> <b>${filename}</b>
            </div>
            <i data-lucide="chevron-down" class="toggle-icon" style="transition: transform 0.3s; transform: ${isOpen ? 'rotate(180deg)' : 'rotate(0deg)'}"></i>
        `;
        
        const content = document.createElement('div');
        content.className = 'analysis-content';
        content.style.display = isOpen ? 'block' : 'none';
        
        header.onclick = () => {
            const isCurrentlyOpen = content.style.display === 'block';
            content.style.display = isCurrentlyOpen ? 'none' : 'block';
            const icon = header.querySelector('.toggle-icon');
            if (icon) icon.style.transform = isCurrentlyOpen ? 'rotate(0deg)' : 'rotate(180deg)';
        };
        
        wrapper.appendChild(header);
        wrapper.appendChild(content);
        contentContainer = content;
    }
    
    currentTarget = contentContainer;

    // --- Summary Banner ---
    const contractType = data.contract_type || 'Contract';
    const effectiveDate = data.dates?.effective_date || data.effective_date || null;
    const banner = document.createElement('div');
    banner.className = 'summary-banner';
    banner.innerHTML = `
        <div class="summary-icon"><i data-lucide="file-check-2"></i></div>
        <div class="summary-meta">
            <div class="summary-type">${contractType}</div>
            <div class="summary-date">
                <i data-lucide="calendar" style="width:13px;height:13px;"></i>
                ${effectiveDate && effectiveDate !== 'Not Found' ? 'Effective: ' + effectiveDate : 'Effective date not specified'}
            </div>
        </div>
        <div class="summary-badge">✓ Analyzed</div>
    `;
    currentTarget.appendChild(banner);

    // --- Key Points ---
    if (data.key_points && Array.isArray(data.key_points) && data.key_points.length > 0) {
        const kpSection = buildSection('list-checks', 'Key Points');
        const kpList = document.createElement('div');
        kpList.className = 'key-points-list';
        data.key_points.forEach((point, i) => {
            if (!point || point === '...') return;
            const item = document.createElement('div');
            item.className = 'key-point-item';
            item.innerHTML = `
                <div class="kp-index">${i + 1}</div>
                <div class="kp-text">${point}</div>
            `;
            kpList.appendChild(item);
        });
        kpSection.appendChild(kpList);
        currentTarget.appendChild(kpSection);
    }

    // --- Contracting Parties ---
    if (data.parties && data.parties.length > 0) {
        const partiesSection = buildSection('users', 'Contracting Parties');
        const partiesList = document.createElement('div');
        partiesList.className = 'parties-list';
        data.parties.forEach((party, index) => {
            const initials = (party.name || 'P').split(' ').filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
            const hasAddress = party.address && party.address !== 'Not Found';
            const hasRole = party.role && party.role !== 'Not Found';
            const card = document.createElement('div');
            card.className = 'party-card';
            card.innerHTML = `
                <div class="party-avatar">${initials}</div>
                <div class="party-info">
                    <div class="party-name">${party.name || 'Unknown Party'}</div>
                    ${hasRole ? `<div class="party-role">${party.role}</div>` : ''}
                    ${hasAddress ? `<div class="party-address">${party.address}</div>` : ''}
                </div>
                <div class="party-badge">Party ${index + 1}</div>
            `;
            partiesList.appendChild(card);
        });
        partiesSection.appendChild(partiesList);
        currentTarget.appendChild(partiesSection);
    }

    // --- Dates ---
    if (data.dates) {
        const dateFields = [
            { key: 'effective_date',  label: 'Effective Date' },
            { key: 'expiration_date', label: 'Expiration Date' },
            { key: 'execution_date',  label: 'Execution Date' },
            { key: 'renewal_date',    label: 'Renewal Date' },
        ];
        renderGridSection('calendar', 'Key Dates', data.dates, dateFields);
    }

    // --- Financial Terms ---
    if (data.financial_terms) {
        const finFields = [
            { key: 'contract_value',       label: 'Contract Value' },
            { key: 'currency',             label: 'Currency' },
            { key: 'payment_terms',        label: 'Payment Terms' },
            { key: 'late_payment_penalty', label: 'Late Payment Penalty' },
            { key: 'liability_cap',        label: 'Liability Cap' },
        ];
        renderGridSection('credit-card', 'Financial Terms', data.financial_terms, finFields);
    }

    // --- Term & Termination ---
    if (data.term_and_termination) {
        const termFields = [
            { key: 'contract_duration',           label: 'Duration' },
            { key: 'notice_period',               label: 'Notice Period' },
            { key: 'auto_renewal',                label: 'Auto-Renewal' },
            { key: 'termination_for_cause',       label: 'Termination for Cause' },
            { key: 'termination_for_convenience', label: 'Termination for Convenience' },
        ];
        renderClauseSection('clock', 'Term & Termination', data.term_and_termination, termFields);
    }

    // --- Legal Framework ---
    if (data.legal_framework) {
        const legalFields = [
            { key: 'governing_law',      label: 'Governing Law' },
            { key: 'jurisdiction',       label: 'Jurisdiction' },
            { key: 'dispute_resolution', label: 'Dispute Resolution' },
            { key: 'arbitration_clause', label: 'Arbitration' },
        ];
        renderClauseSection('landmark', 'Legal Framework', data.legal_framework, legalFields);
    }

    // --- Intellectual Property ---
    if (data.intellectual_property) {
        const ipFields = [
            { key: 'ip_ownership',  label: 'IP Ownership' },
            { key: 'license_grant', label: 'License Grant' },
            { key: 'work_for_hire', label: 'Work for Hire' },
        ];
        renderClauseSection('lightbulb', 'Intellectual Property', data.intellectual_property, ipFields);
    }

    // --- Confidentiality ---
    if (data.confidentiality) {
        const confFields = [
            { key: 'confidentiality_clause', label: 'Confidentiality Clause' },
            { key: 'nda_duration',           label: 'NDA Duration' },
            { key: 'exceptions',             label: 'Exceptions' },
        ];
        renderClauseSection('lock', 'Confidentiality & NDA', data.confidentiality, confFields);
    }

    // --- Warranties & Representations ---
    if (data.warranties_and_representations) {
        const warFields = [
            { key: 'seller_warranties',        label: 'Seller Warranties' },
            { key: 'buyer_warranties',         label: 'Buyer Warranties' },
            { key: 'disclaimer_of_warranties', label: 'Disclaimer' },
        ];
        renderClauseSection('badge-check', 'Warranties & Representations', data.warranties_and_representations, warFields);
    }

    // --- Indemnification ---
    if (data.indemnification) {
        const indFields = [
            { key: 'indemnification_clause', label: 'Indemnification Clause' },
            { key: 'indemnification_cap',    label: 'Indemnification Cap' },
            { key: 'mutual_indemnification', label: 'Mutual Indemnification' },
        ];
        renderClauseSection('shield', 'Indemnification', data.indemnification, indFields);
    }

    // --- Critical Clauses ---
    if (data.clauses) {
        const clauseLabels = {
            audit_rights:        'Audit Rights',
            non_compete:         'Non-Compete',
            non_solicitation:    'Non-Solicitation',
            force_majeure:       'Force Majeure',
            assignment:          'Assignment',
            entire_agreement:    'Entire Agreement',
            severability:        'Severability',
            waiver:              'Waiver',
            amendment_procedure: 'Amendment Procedure',
        };
        const clausesSection = buildSection('shield-check', 'Critical Clauses');
        const clausesList = document.createElement('div');
        clausesList.className = 'clauses-list';
        Object.entries(data.clauses).forEach(([key, value]) => {
            const label = clauseLabels[key] || key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
            const isNotFound = !value || value === 'Not Found';
            const row = document.createElement('div');
            row.className = 'clause-row';
            row.innerHTML = `
                <div class="clause-status-dot ${isNotFound ? 'not-found' : 'found'}"></div>
                <div class="clause-content">
                    <div class="clause-name">${label}</div>
                    <div class="clause-text${isNotFound ? ' not-found' : ''}">${isNotFound ? 'Not present in this contract' : value}</div>
                </div>
            `;
            clausesList.appendChild(row);
        });
        clausesSection.appendChild(clausesList);
        currentTarget.appendChild(clausesSection);
    }

    // --- Obligations & SLA ---
    if (data.obligations) {
        const oblFields = [
            { key: 'key_deliverables',        label: 'Key Deliverables' },
            { key: 'service_level_agreement', label: 'SLA' },
            { key: 'performance_standards',   label: 'Performance Standards' },
        ];
        renderClauseSection('clipboard-check', 'Obligations & SLA', data.obligations, oblFields);
    }

    // --- Special Provisions ---
    if (data.special_provisions && data.special_provisions !== 'Not Found') {
        const spSection = buildSection('star', 'Special Provisions');
        const body = document.createElement('div');
        body.className = 'result-section-body single-col';
        const card = document.createElement('div');
        card.className = 'result-card';
        card.innerHTML = `<span class="term-value">${data.special_provisions}</span>`;
        body.appendChild(card);
        spSection.appendChild(body);
        currentTarget.appendChild(spSection);
    }

    resultsContainer.appendChild(wrapper);
    if (window.lucide) lucide.createIcons();
}

// Helper: build a section wrapper with icon header
function buildSection(icon, title) {
    const section = document.createElement('div');
    section.className = 'result-section';
    section.innerHTML = `
        <div class="result-section-header">
            <i data-lucide="${icon}"></i>
            <h3>${title}</h3>
        </div>
    `;
    return section;
}

// Helper: 2-column field grid section (only renders if at least one value found)
function renderGridSection(icon, title, obj, fields) {
    const hasAny = fields.some(f => obj[f.key] && obj[f.key] !== 'Not Found');
    if (!hasAny) return;
    const section = buildSection(icon, title);
    const body = document.createElement('div');
    body.className = 'result-section-body';
    fields.forEach(({ key, label }) => {
        const val = obj[key];
        const isNotFound = !val || val === 'Not Found';
        const card = document.createElement('div');
        card.className = 'result-card';
        card.innerHTML = `
            <span class="term-label">${label}</span>
            <span class="term-value${isNotFound ? ' not-found' : ''}">${isNotFound ? 'Not specified' : val}</span>
        `;
        body.appendChild(card);
    });
    section.appendChild(body);
    currentTarget.appendChild(section);
}

// Helper: clause-row list section (always renders; "Not specified" for missing)
function renderClauseSection(icon, title, obj, fields) {
    if (!obj) return;
    const section = buildSection(icon, title);
    const list = document.createElement('div');
    list.className = 'clauses-list';
    fields.forEach(({ key, label }) => {
        const value = obj[key];
        const isNotFound = !value || value === 'Not Found';
        const row = document.createElement('div');
        row.className = 'clause-row';
        row.innerHTML = `
            <div class="clause-status-dot ${isNotFound ? 'not-found' : 'found'}"></div>
            <div class="clause-content">
                <div class="clause-name">${label}</div>
                <div class="clause-text${isNotFound ? ' not-found' : ''}">${isNotFound ? 'Not specified' : value}</div>
            </div>
        `;
        list.appendChild(row);
    });
    section.appendChild(list);
    currentTarget.appendChild(section);
}

function createResultCard(label, value) {
    const card = document.createElement('div');
    card.className = 'result-card';
    const isNotFound = !value || value === 'Not Found';
    card.innerHTML = `
        <span class="term-label">${label}</span>
        <span class="term-value${isNotFound ? ' not-found' : ''}">${isNotFound ? 'Not specified' : value}</span>
    `;
    return card;
}


async function sendQuery() {
    const text = queryInput.value.trim();
    if (!text) return;

    addChatMessage('user', text);
    queryInput.value = '';
    chatContainer.scrollTop = chatContainer.scrollHeight;

    // Typing indicator
    const typingId = 'typing-' + Date.now();
    const typingDiv = document.createElement('div');
    typingDiv.className = 'message ai';
    typingDiv.id = typingId;
    typingDiv.innerHTML = '<div class="ai-plain typing-indicator"><span></span><span></span><span></span></div>';
    chatContainer.appendChild(typingDiv);
    chatContainer.scrollTop = chatContainer.scrollHeight;

    try {
        const response = await fetch('/query/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ question: text, contract_id: 'all' })
        });

        const result = await response.json();
        document.getElementById(typingId)?.remove();

        if (response.ok) {
            addChatMessage('ai', result.response);
        } else {
            addChatMessage('ai', 'Sorry, I encountered an error: ' + (result.error || 'Unknown error'));
        }
    } catch (error) {
        document.getElementById(typingId)?.remove();
        addChatMessage('ai', 'Error connecting to the server.');
    }
}


function addChatMessage(type, text) {
    // Remove placeholder on first message
    const placeholder = chatContainer.querySelector('.chat-placeholder');
    if (placeholder) placeholder.remove();

    const msgDiv = document.createElement('div');
    msgDiv.className = `message ${type}`;

    if (type === 'ai') {
        msgDiv.innerHTML = formatAIResponse(text);
    } else {
        msgDiv.innerText = text;
    }

    chatContainer.appendChild(msgDiv);
    chatContainer.scrollTop = chatContainer.scrollHeight;
}

function formatAIResponse(text) {
    // Try to parse structured sections: **Answer:**, **Reasoning:**, **Contract Reference:**, **Confidence:**
    const sections = {
        'Answer':             { icon: '💡', class: 'ai-answer' },
        'Reasoning':          { icon: '🔍', class: 'ai-reasoning' },
        'Contract Reference': { icon: '📄', class: 'ai-reference' },
        'Confidence':         { icon: '✅', class: 'ai-confidence' },
    };

    let hasStructure = false;
    let html = '';

    for (const [label, meta] of Object.entries(sections)) {
        // Match **Label:** content (up to next ** or end of string)
        const pattern = new RegExp(`\\*\\*${label}:\\*\\*\\s*([\\s\\S]*?)(?=\\*\\*(?:Answer|Reasoning|Contract Reference|Confidence):|$)`, 'i');
        const match = text.match(pattern);
        if (match) {
            hasStructure = true;
            const content = match[1].trim();
            if (content) {
                // Add confidence color
                let confClass = '';
                if (label === 'Confidence') {
                    if (/high/i.test(content))   confClass = 'conf-high';
                    else if (/medium/i.test(content)) confClass = 'conf-med';
                    else confClass = 'conf-low';
                }
                html += `
                    <div class="ai-section ${meta.class} ${confClass}">
                        <div class="ai-section-label">${meta.icon} ${label}</div>
                        <div class="ai-section-body markdown-body">${marked.parse(content)}</div>
                    </div>`;
            }
        }
    }

    // Fallback: if no structured pattern matched, render as plain text
    if (!hasStructure) {
        return `<div class="ai-plain markdown-body">${marked.parse(text)}</div>`;
    }

    return html;
}

function escapeHtml(str) {
    return str; // Keep placeholder if used elsewhere, otherwise we rely on marked.js
}


function setLoading(isLoading) {
    if (isLoading) {
        loadingIndicator.classList.remove('hidden');
        uploadBtn.disabled = true;
    } else {
        loadingIndicator.classList.add('hidden');
        uploadBtn.disabled = false;
    }
}

function updateStatus(text, color) {
    const dot = headerStatus.querySelector('.status-dot');
    headerStatus.innerHTML = `<span class="status-dot" style="background: ${color}; box-shadow: 0 0 8px ${color}"></span> ${text}`;
}
