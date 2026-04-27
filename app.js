// LocalStorage Database Wrapper
const DB = {
    getRecords: () => JSON.parse(localStorage.getItem('deliveries')) || [],
    saveRecords: (records) => localStorage.setItem('deliveries', JSON.stringify(records)),
    addRecord: (record) => {
        const records = DB.getRecords();
        records.unshift({
            id: Date.now(),
            date: new Date().toISOString(),
            status: 'Pending', // Pending, Delivered, Cancelled, Rejected
            ...record
        });
        DB.saveRecords(records);
    },
    updateRecord: (id, updates) => {
        const records = DB.getRecords();
        const index = records.findIndex(r => r.id === id);
        if (index !== -1) {
            records[index] = { ...records[index], ...updates };
            DB.saveRecords(records);
        }
    },
    clearAll: () => localStorage.removeItem('deliveries')
};

// PWA Install Logic
let deferredPrompt;
const installBtn = document.getElementById('install-btn');

console.log('App initialization...');

window.addEventListener('beforeinstallprompt', (e) => {
    console.log('beforeinstallprompt event fired!');
    e.preventDefault();
    deferredPrompt = e;
    installBtn.classList.remove('hidden');
});

window.addEventListener('appinstalled', (evt) => {
    console.log('App was installed');
    installBtn.classList.add('hidden');
});

installBtn.addEventListener('click', async () => {
    console.log('Install button clicked');
    if (deferredPrompt) {
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        console.log(`User response to install prompt: ${outcome}`);
        if (outcome === 'accepted') {
            installBtn.classList.add('hidden');
        }
        deferredPrompt = null;
    } else {
        console.warn('deferredPrompt is null, cannot trigger install prompt');
        alert('Install prompt not ready yet. Please ensure you are using Chrome on a secure connection (HTTPS) or localhost.');
    }
});

document.getElementById('pwa-status-btn').addEventListener('click', () => {
    const swStatus = ('serviceWorker' in navigator) ? 'Supported' : 'Not Supported';
    const isPWA = window.matchMedia('(display-mode: standalone)').matches ? 'Yes' : 'No';
    alert(`PWA Status:\nService Worker: ${swStatus}\nStandalone Mode: ${isPWA}\nInstall Prompt Ready: ${!!deferredPrompt}`);
});

// UI Elements
const form = document.getElementById('delivery-form');
const list = document.getElementById('delivery-list');
const totalLabel = document.getElementById('total-deliveries');
const pendingLabel = document.getElementById('pending-count');
const clearBtn = document.getElementById('clear-btn');

// Modal Elements
const modal = document.getElementById('payment-modal');
const finalStatusSelect = document.getElementById('final-status');
const paymentMethodSelect = document.getElementById('payment-method');
const upiGroup = document.getElementById('upi-group');
const partialGroup = document.getElementById('partial-group');
const upiInput = document.getElementById('upi-screenshot');
const deliveryPhotoInput = document.getElementById('delivery-photo');
const previewBox = document.getElementById('screenshot-preview');
const photoPreviewBox = document.getElementById('photo-preview');
const confirmBtn = document.getElementById('confirm-payment');
const cancelModalBtn = document.getElementById('cancel-modal');

let currentActiveId = null;
let currentScreenshot = null;
let currentDeliveryPhoto = null;
let currentFilter = 'all';

// Handle UI Toggles
finalStatusSelect.addEventListener('change', (e) => {
    document.getElementById('payment-options-group').classList.toggle('hidden', e.target.value !== 'Delivered');
});

paymentMethodSelect.addEventListener('change', (e) => {
    upiGroup.classList.toggle('hidden', e.target.value !== 'UPI');
    partialGroup.classList.toggle('hidden', e.target.value !== 'Partial');
});

upiInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = (event) => {
            currentScreenshot = event.target.result;
            previewBox.innerHTML = `<img src="${currentScreenshot}">`;
        };
        reader.readAsDataURL(file);
    }
});

deliveryPhotoInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = (event) => {
            currentDeliveryPhoto = event.target.result;
            photoPreviewBox.innerHTML = `<img src="${currentDeliveryPhoto}">`;
        };
        reader.readAsDataURL(file);
    }
});

// Logic
window.setFilter = (filter) => {
    currentFilter = filter;
    document.querySelectorAll('.stat-card').forEach(card => card.classList.remove('active'));
    document.getElementById(`stat-${filter}`).classList.add('active');
    
    const filterMsg = document.getElementById('active-filter-msg');
    if (filter === 'all') {
        filterMsg.classList.add('hidden');
    } else {
        filterMsg.classList.remove('hidden');
        filterMsg.innerText = `Showing: ${filter.charAt(0).toUpperCase() + filter.slice(1)}`;
    }
    
    render();
};

window.sendWhatsApp = (id) => {
    const records = DB.getRecords();
    const item = records.find(r => r.id === id);
    if (!item || !item.mobile) return;
    
    const balance = item.balance || item.amount;
    const message = `*Payment Reminder from DeliveryPro*\n\nHi ${item.name},\nThis is a reminder regarding your delivery of: ${item.items}.\nTotal Amount: ₹${parseFloat(item.amount).toFixed(2)}\nPending Balance: *₹${parseFloat(balance).toFixed(2)}*\n\nPlease clear the dues at your earliest. Thank you!`;
    
    const encodedMsg = encodeURIComponent(message);
    window.open(`https://wa.me/${item.mobile.replace(/\D/g, '')}?text=${encodedMsg}`, '_blank');
};

function render() {
    const records = DB.getRecords();
    list.innerHTML = '';
    
    let pendingCount = 0;
    let duesCount = 0;
    let deliveredCount = 0;
    const now = new Date();

    const filteredRecords = records.filter(item => {
        const hasBalance = (item.balance > 0) || (item.paymentMethod === 'Credit');
        
        if (item.status === 'Pending') pendingCount++;
        if (hasBalance) duesCount++;
        if (item.status === 'Delivered' && !hasBalance) deliveredCount++;

        if (currentFilter === 'pending') return item.status === 'Pending';
        if (currentFilter === 'dues') return hasBalance;
        if (currentFilter === 'delivered') return item.status === 'Delivered';
        return true;
    });

    filteredRecords.forEach(item => {
        const itemDate = new Date(item.date);
        const daysDiff = Math.floor((now - itemDate) / (1000 * 60 * 60 * 24));
        const isOverdue = item.status === 'Pending' && daysDiff > 7;
        const hasBalance = (item.balance > 0) || (item.paymentMethod === 'Credit');
        const displayBalance = item.balance !== undefined ? item.balance : item.amount;

        const div = document.createElement('div');
        div.className = `delivery-item ${isOverdue ? 'overdue' : ''}`;
        
        const statusClass = item.status === 'Pending' ? (isOverdue ? 'status-overdue' : 'status-pending') : 
                          (item.status === 'Delivered' ? 'status-paid' : 'status-cancelled');

        div.innerHTML = `
            <div class="delivery-header">
                <div class="delivery-info">
                    <h3>${item.name}</h3>
                    <p style="color: var(--primary); font-size: 0.85rem; font-weight: 600;">📞 ${item.mobile || 'No mobile'}</p>
                    <p>${item.address || 'No address'}</p>
                </div>
                <div class="status-badge ${statusClass}">
                    ${item.status === 'Pending' ? (isOverdue ? 'OVERDUE' : 'OUT FOR DELIVERY') : item.status.toUpperCase()}
                </div>
            </div>
            
            <div class="items-tag">📦 ${item.items}</div>
            
            <div class="delivery-details">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="font-size: 1.1rem; font-weight: 700;">₹${parseFloat(item.amount).toFixed(2)}</span>
                    <span style="font-size: 0.75rem; color: var(--text-dim);">${itemDate.toLocaleDateString()}</span>
                </div>
                
                ${item.status === 'Pending' ? 
                    `<button onclick="openPaymentModal(${item.id}, ${item.amount})" class="btn btn-primary btn-small" style="margin-top:10px;">Complete Delivery</button>` : 
                    `<div style="margin-top:10px;">
                        <p style="font-size: 0.8rem; color: var(--text-dim);">Paid via: ${item.paymentMethod || 'N/A'}</p>
                        ${hasBalance ? `<p style="color: var(--danger); font-weight: 700; font-size: 0.9rem;">Balance Due: ₹${parseFloat(displayBalance).toFixed(2)}</p>` : ''}
                    </div>`
                }
                
                <div style="display: flex; gap: 10px; margin-top: 10px; flex-wrap: wrap;">
                    ${hasBalance && item.mobile ? `<button onclick="sendWhatsApp(${item.id})" class="btn btn-whatsapp btn-small" style="width: auto; flex: 1;">WhatsApp Dues</button>` : ''}
                    <div style="display: flex; gap: 8px;">
                        ${item.deliveryPhoto ? `<button onclick="viewImage('${item.deliveryPhoto}')" class="maps-link">📸 Photo</button>` : ''}
                        ${item.screenshot ? `<button onclick="viewImage('${item.screenshot}')" class="maps-link">💰 Proof</button>` : ''}
                        ${item.mapsLink ? `<a href="${item.mapsLink}" target="_blank" class="maps-link">📍 Maps</a>` : ''}
                    </div>
                </div>
            </div>
        `;
        list.appendChild(div);
    });

    totalLabel.innerText = records.length;
    pendingLabel.innerText = pendingCount;
    document.getElementById('dues-count').innerText = duesCount;
    document.getElementById('delivered-count').innerText = deliveredCount;
}

window.openPaymentModal = (id, amount) => {
    currentActiveId = id;
    currentScreenshot = null;
    currentDeliveryPhoto = null;
    previewBox.innerHTML = '';
    photoPreviewBox.innerHTML = '';
    deliveryPhotoInput.value = '';
    upiInput.value = '';
    document.getElementById('modal-amount').innerText = `Total Amount to Collect: ₹${amount}`;
    modal.classList.add('active');
};

window.viewImage = (base64) => {
    const win = window.open();
    win.document.write(`<img src="${base64}" style="max-width:100%">`);
};

confirmBtn.addEventListener('click', () => {
    const updates = {
        status: finalStatusSelect.value,
        paymentMethod: paymentMethodSelect.value,
        screenshot: currentScreenshot,
        deliveryPhoto: currentDeliveryPhoto
    };

    if (updates.status === 'Delivered') {
        if (updates.paymentMethod === 'Partial') {
            const paid = parseFloat(document.getElementById('partial-amount').value) || 0;
            const records = DB.getRecords();
            const record = records.find(r => r.id === currentActiveId);
            updates.paidAmount = paid;
            updates.balance = record.amount - paid;
            // Keep it pending if there's a balance
            if (updates.balance > 0) {
                updates.status = 'Pending';
            }
        }
    }

    DB.updateRecord(currentActiveId, updates);
    modal.classList.remove('active');
    render();
});

cancelModalBtn.addEventListener('click', () => modal.classList.remove('active'));

form.addEventListener('submit', (e) => {
    e.preventDefault();
    
    const record = {
        name: document.getElementById('cust-name').value,
        mobile: document.getElementById('cust-mobile').value,
        items: document.getElementById('items-list').value,
        amount: document.getElementById('total-amount').value,
        address: document.getElementById('cust-address').value,
        mapsLink: document.getElementById('maps-link').value
    };

    DB.addRecord(record);
    form.reset();
    render();
});

clearBtn.addEventListener('click', () => {
    if(confirm('Are you sure you want to clear all history?')) {
        DB.clearAll();
        render();
    }
});

render();
