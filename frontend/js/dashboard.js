let exercisesList = [];
let weightChartInstance = null;
let volumeChartInstance = null;
let onermChartInstance = null;
let activeTimer = null;
let secondsElapsed = 0;
let socket = null;
let activeTrainerRoom = null;

let _isDashboardInitializing = false;

async function initDashboard() {
    if (_isDashboardInitializing) return;
    _isDashboardInitializing = true;
    
    try {
        const user = JSON.parse(localStorage.getItem('user'));
        if (user) {
            document.getElementById('userNameDisplay').textContent = user.name;
        }

        // Initialize Flatpickr for date inputs
        if (typeof flatpickr !== 'undefined') {
            flatpickr("#workoutDate", { defaultDate: "today", dateFormat: "Y-m-d" });
            flatpickr("#progressDate", { defaultDate: "today", dateFormat: "Y-m-d" });
            flatpickr("#nutritionDate", { defaultDate: "today", dateFormat: "Y-m-d" });
        }

        const dateOptions = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
        document.getElementById('currentDate').innerHTML = `<i class="fa-regular fa-calendar"></i> ${new Date().toLocaleDateString(undefined, dateOptions)}`;

        // Mobile sidebar toggle
        const mobileBtn = document.getElementById('mobileMenuBtn');
        const sidebar = document.querySelector('.sidebar');
        const overlay = document.getElementById('sidebarOverlay');
        if (mobileBtn && sidebar && overlay) {
            mobileBtn.addEventListener('click', () => { sidebar.classList.toggle('open'); overlay.classList.toggle('hidden'); });
            overlay.addEventListener('click', () => { sidebar.classList.remove('open'); overlay.classList.add('hidden'); });
        }

        const [exercises, dashboardData, analyticsData, activePlan, profile, trainersSub, gamification] = await Promise.all([
            ApiService.getExercises(),
            loadDashboardData(),
            loadAdvancedAnalytics(),
            loadActivePlan(),
            loadProfileData(),
            loadTrainersAndSubscription(),
            loadGamificationStats()
        ]);
        
        // Populate exercises from the prefetched list
        exercisesList = exercises;
        populateExercisesUI();
        
        setupDashboardListeners();
        setupAILogic();
    } catch (error) {
        console.error('Failed to init dashboard', error);
    } finally {
        _isDashboardInitializing = false;
        hideLoader();
    }
}

function populateExercisesUI(filterBy = "") {
    const select = document.getElementById('exerciseSelect');
    const muscleFilter = document.getElementById('muscleFilter');
    const liveSelect = document.getElementById('liveWorkoutSelect');

    if (select) {
        let html = '<option value="">Select Exercise</option>';
        exercisesList
            .filter(ex => filterBy === "" || ex.muscle_group === filterBy)
            .forEach(ex => {
                html += `<option value="${ex.id}">${ex.name} (${ex.muscle_group})</option>`;
            });
        select.innerHTML = html;
    }
    
    if (muscleFilter && muscleFilter.innerHTML === '<option value="">All Muscles</option>') {
        const muscles = [...new Set(exercisesList.map(e => e.muscle_group))];
        let muscleHtml = '<option value="">All Muscles</option>';
        muscles.forEach(m => {
            muscleHtml += `<option value="${m}">${m}</option>`;
        });
        muscleFilter.innerHTML = muscleHtml;
        muscleFilter.onchange = (e) => populateExercisesUI(e.target.value);
    }

    if (liveSelect) {
        let liveHtml = '<option value="">Select exercise to start...</option>';
        exercisesList.forEach(ex => {
            liveHtml += `<option value="${ex.id}">${ex.name}</option>`;
        });
        liveSelect.innerHTML = liveHtml;
    }
}

async function loadGamificationStats() {
    try {
        const stats = await ApiService.getGamificationStats();
        if (stats) {
            document.getElementById('userLevel').textContent = stats.level;
            
            let xpNeeded = 100 * stats.level;
            let percentage = (stats.xp / xpNeeded) * 100;
            
            document.getElementById('xpText').textContent = `${stats.xp} / ${xpNeeded} XP`;
            document.getElementById('xpBar').style.width = `${Math.min(percentage, 100)}%`;

            const badgesContainer = document.getElementById('badgesContainer');
            if (badgesContainer && stats.badges) {
                if (stats.badges.length === 0) {
                    badgesContainer.innerHTML = '<p class="text-muted" style="grid-column: 1/-1;">No badges earned yet. Keep working out!</p>';
                } else {
                    badgesContainer.innerHTML = stats.badges.map(b => `
                        <div class="glass-panel" style="padding: 15px; display: flex; flex-direction: column; align-items: center; gap: 5px; border-color: var(--neon-magenta);">
                            <i class="fa-solid ${b.icon_class} text-gradient" style="font-size: 2rem;"></i>
                            <strong style="font-size: 0.9rem;">${b.badge_name}</strong>
                        </div>
                    `).join('');
                }
            }
        }
    } catch (error) {}
}

async function loadProfileData() {
    try {
        const profile = await ApiService.getProfile();
        if (profile) {
            document.getElementById('profileName').value = profile.name || '';
            document.getElementById('profileAge').value = profile.age || '';
            document.getElementById('profileHeight').value = profile.height || '';
            document.getElementById('profileWeight').value = profile.weight || '';
            document.getElementById('profileGoalWeight').value = profile.goal_weight || '';
            if (profile.primary_goal) {
                document.getElementById('profileGoal').value = profile.primary_goal;
            }
            
            if (profile.goal_weight) {
                document.getElementById('statGoal').textContent = profile.goal_weight + ' kg';
            }

            // Sync weight to overview panel if no progress entries are logged
            if (profile.weight) {
                const statWeightEl = document.getElementById('statWeight');
                if (statWeightEl && (statWeightEl.textContent === '-- kg' || !statWeightEl.textContent)) {
                    statWeightEl.textContent = profile.weight + ' kg';
                }
            }

            if (profile.profile_image) {
                document.getElementById('profileImagePreview').src = profile.profile_image;
                const avatar = document.querySelector('.avatar');
                if (avatar) {
                    avatar.innerHTML = `<img src="${profile.profile_image}" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">`;
                }
            }
        }
    } catch (error) {}
}

// fetchExercises is now handled inside populateExercisesUI to avoid extra API calls

async function loadDashboardData() {
    try {
        const [workouts, progress] = await Promise.all([
            ApiService.getWorkouts(),
            ApiService.getProgress()
        ]);

        renderWorkouts(workouts);
        renderProgress(progress);
        updateStats(workouts, progress);
        if (typeof Chart !== 'undefined') {
            renderChart(progress);
        }
    } catch (error) {}
}

async function loadAdvancedAnalytics() {
    try {
        const [volData, onermData] = await Promise.all([
            ApiService.getVolumeAnalytics(),
            ApiService.getOneRMAnalytics()
        ]);
        if (typeof Chart !== 'undefined') {
            renderAdvancedCharts(volData.volume, onermData.onerm);
        }
    } catch(err) {}
}

let activePlanData = null;

async function loadActivePlan() {
    try {
        const res = await ApiService.getActivePlan();
        const list = document.getElementById('workoutsList');
        
        // Clean existing active plan banners to avoid duplication
        if (list) {
            const oldBanners = list.querySelectorAll('.active-plan-banner-wrapper');
            oldBanners.forEach(b => b.remove());
        }

        if (res.plan) {
            activePlanData = res.plan;
            const planHtml = `
                <div class="active-plan-banner-wrapper" style="background: rgba(0, 243, 255, 0.15); border-left: 4px solid var(--neon-cyan); padding: 16px; border-radius: 8px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: center; gap: 12px; border-color: var(--neon-cyan);">
                    <div>
                        <h4 style="color: var(--neon-cyan); margin: 0 0 4px 0; font-size:1rem; font-weight:700;"><i class="fa-solid fa-bolt"></i> Active Plan: ${res.plan.plan_name}</h4>
                        <p style="font-size: 0.85rem; color: var(--text-muted); margin: 0;">Goal: ${res.plan.goal.toUpperCase()}</p>
                    </div>
                    <button class="btn-primary" onclick="document.querySelector('[data-target=\\'ai-planner\\']').click()" style="padding: 8px 16px; font-size: 0.8rem; height: auto; display: inline-flex; align-items: center; gap: 6px;">
                        <i class="fa-solid fa-eye"></i> View Plan Details
                    </button>
                </div>
            `;
            if (list) list.insertAdjacentHTML('afterbegin', planHtml);
            
            // Render details in the AI Planner tab
            renderActiveAIPlan(res.plan);
        } else {
            activePlanData = null;
            renderActiveAIPlan(null);
        }
    } catch(err) {
        console.error('Failed to load active plan', err);
    }
}

async function loadTrainersAndSubscription() {
    try {
        const [trainersRes, subRes] = await Promise.all([
            ApiService.getTrainers(),
            ApiService.getActiveSubscription()
        ]);

        const list = document.getElementById('trainersList');
        if (trainersRes.trainers && list) {
            list.innerHTML = trainersRes.trainers.map(t => {
                const isSubscribed = subRes.subscription && subRes.subscription.trainer_id === t.id;
                const bannerColors = ['from-purple-600 to-cyan-500','from-pink-500 to-orange-500','from-green-500 to-cyan-500','from-blue-600 to-purple-500'];
                const gradients = [
                    'linear-gradient(135deg,rgba(99,102,241,0.6),rgba(6,182,212,0.6))',
                    'linear-gradient(135deg,rgba(236,72,153,0.6),rgba(249,115,22,0.6))',
                    'linear-gradient(135deg,rgba(16,185,129,0.6),rgba(6,182,212,0.6))',
                    'linear-gradient(135deg,rgba(37,99,235,0.6),rgba(99,102,241,0.6))'
                ];
                const grad = gradients[t.id % gradients.length];
                const avatarLetter = (t.name || 'T').charAt(0).toUpperCase();
                return `
                <div class="trainer-card">
                    <div class="trainer-card-banner" style="background:${grad}"></div>
                    <div class="trainer-card-body">
                        <div class="trainer-avatar" style="display:flex;align-items:center;justify-content:center">
                            ${t.profile_image ? `<img src="${t.profile_image}" style="width:100%;height:100%;object-fit:cover;border-radius:50%">` : avatarLetter}
                        </div>
                        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:4px">
                            <div>
                                <div class="trainer-name">${t.name} <i class="fa-solid fa-circle-check" style="color:var(--neon-cyan);font-size:0.85rem"></i></div>
                                <div class="trainer-spec">${t.specialty}</div>
                            </div>
                            <div class="trainer-rating"><i class="fa-solid fa-star"></i> ${t.rating || '5.0'}</div>
                        </div>
                        <p class="trainer-bio">${t.bio || 'Certified professional coach ready to help you reach your fitness goals.'}</p>
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
                            <div class="trainer-price">$${t.monthly_price}<span>/month</span></div>
                            ${isSubscribed ? '<span class="badge badge-green"><i class="fa-solid fa-check"></i> Subscribed</span>' : ''}
                        </div>
                        ${isSubscribed 
                            ? `<button class="btn-secondary" style="width:100%" disabled><i class="fa-solid fa-comments"></i> Message Trainer</button>` 
                            : `<button class="btn-primary" style="width:100%" onclick="subscribeTrainer(${t.id})"><i class="fa-solid fa-bolt"></i> Hire Trainer</button>`}
                    </div>
                </div>`;
            }).join('');
        }

        if (subRes.subscription) {
            document.getElementById('navChat').classList.remove('hidden');
            document.getElementById('chatTrainerName').textContent = subRes.subscription.trainer_name;
            setupSocketIO(subRes.subscription);
        }
    } catch(err) {}
}

function renderWorkouts(workouts) {
    const list = document.getElementById('workoutsList');
    if (!list) return;

    if (workouts.length === 0) {
        list.innerHTML = '<p class="text-muted">No workouts logged yet.</p>';
        return;
    }

    list.innerHTML = workouts.map(w => `
        <div class="list-item">
            <div class="item-main">
                <div class="item-title"><i class="fa-solid fa-dumbbell" style="color:var(--neon-purple);margin-right:8px;font-size:0.85rem"></i>${w.exercise_name}</div>
                <div class="item-sub"><i class="fa-regular fa-calendar" style="margin-right:4px"></i>${new Date(w.date).toLocaleDateString()} &nbsp;·&nbsp; ${w.sets} Sets × ${w.reps} Reps</div>
            </div>
            <button class="item-action" onclick="deleteWorkout(${w.id})" title="Remove"><i class="fa-solid fa-trash"></i></button>
        </div>
    `).join('');
}

function renderProgress(progress) {
    const list = document.getElementById('progressList');
    if (!list) return;

    if (progress.length === 0) {
        list.innerHTML = '<p class="text-muted">No progress logged yet.</p>';
        return;
    }

    list.innerHTML = progress.map(p => `
        <div class="list-item">
            <div class="item-main">
                <div class="item-title">${p.weight ? `<span style="color:var(--neon-cyan)">${p.weight} kg</span>` : 'Stats logged'} ${p.calories ? `<span style="color:var(--text-muted);font-size:0.82rem;margin-left:8px">· ${p.calories} kcal</span>` : ''}</div>
                <div class="item-sub"><i class="fa-regular fa-calendar" style="margin-right:4px"></i>${new Date(p.date).toLocaleDateString()} ${p.notes ? `&nbsp;·&nbsp; ${p.notes}` : ''}</div>
            </div>
            <button class="item-action" onclick="deleteProgress(${p.id})" title="Remove"><i class="fa-solid fa-trash"></i></button>
        </div>
    `).join('');
}

function updateStats(workouts, progress) {
    document.getElementById('statWorkouts').textContent = workouts.length;
    if (progress.length > 0) {
        document.getElementById('statWeight').textContent = progress[0].weight ? `${progress[0].weight} kg` : '-- kg';
    } else {
        document.getElementById('statWeight').textContent = '-- kg';
    }
}

function renderChart(progress) {
    const ctx = document.getElementById('weightChart');
    if (!ctx) return;
    const weightData = [...progress].reverse().filter(p => p.weight);
    if (weightData.length === 0) return;

    const labels = weightData.map(p => new Date(p.date).toLocaleDateString());
    const dataPoints = weightData.map(p => p.weight);

    if (weightChartInstance) weightChartInstance.destroy();
    weightChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Body Weight (kg)',
                data: dataPoints,
                borderColor: '#6366f1',
                backgroundColor: 'rgba(99,102,241,0.08)',
                borderWidth: 2.5, tension: 0.4, fill: true,
                pointBackgroundColor: '#6366f1',
                pointRadius: 4, pointHoverRadius: 6
            }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false }, tooltip: { backgroundColor: 'rgba(20,20,28,0.9)', titleColor: '#f1f5f9', bodyColor: '#94a3b8', borderColor: 'rgba(99,102,241,0.3)', borderWidth: 1 } },
            scales: { x: { display: true, ticks: { color: '#4b5563', maxRotation: 0 }, grid: { display: false } }, y: { ticks: { color: '#4b5563' }, grid: { color: 'rgba(255,255,255,0.04)' } } }
        }
    });
}

function renderAdvancedCharts(volumeData, onermData) {
    const volCtx = document.getElementById('volumeChart');
    const onermCtx = document.getElementById('onermChart');
    if (!volCtx || !onermCtx) return;

    let volList = volumeData || [];
    let onermList = onermData || [];

    const isSampleVolume = volList.length === 0;
    const isSampleOnerm = onermList.length === 0;

    // Toggle Sample Data Banner and Badges
    const banner = document.getElementById('analyticsSampleBanner');
    const volBadge = document.getElementById('volSampleBadge');
    const onermBadge = document.getElementById('onermSampleBadge');

    if (banner) {
        if (isSampleVolume && isSampleOnerm) {
            banner.classList.remove('hidden');
            banner.style.display = 'flex';
        } else {
            banner.classList.add('hidden');
            banner.style.display = 'none';
        }
    }
    if (volBadge) {
        if (isSampleVolume) volBadge.classList.remove('hidden');
        else volBadge.classList.add('hidden');
    }
    if (onermBadge) {
        if (isSampleOnerm) onermBadge.classList.remove('hidden');
        else onermBadge.classList.add('hidden');
    }

    // 1. Generate Sample Volume Data if empty
    if (isSampleVolume) {
        const today = new Date();
        volList = [];
        const muscles = ['Chest', 'Legs', 'Back', 'Shoulders'];
        for (let i = 6; i >= 0; i--) {
            const date = new Date(today);
            date.setDate(today.getDate() - i);
            muscles.forEach(m => {
                let multiplier = m === 'Legs' ? 1.4 : m === 'Back' ? 1.2 : m === 'Chest' ? 1.1 : 0.8;
                volList.push({
                    date: date.toISOString(),
                    muscle_group: m,
                    volume: Math.round((1200 + Math.random() * 500) * multiplier)
                });
            });
        }
    }

    // 2. Generate Sample 1RM Data if empty
    if (isSampleOnerm) {
        const today = new Date();
        onermList = [];
        const exercises = ['Bench Press', 'Squats', 'Deadlift'];
        for (let i = 6; i >= 0; i--) {
            const date = new Date(today);
            date.setDate(today.getDate() - i * 3);
            exercises.forEach((ex, idx) => {
                let baseline = idx === 0 ? 80 : idx === 1 ? 100 : 120;
                let progression = baseline + (6 - i) * 3 + Math.random() * 4;
                onermList.push({
                    date: date.toISOString(),
                    exercise: ex,
                    estimated_1rm: Math.round(progression)
                });
            });
        }
    }

    // 3. Render Volume Chart
    if (typeof Chart !== 'undefined') {
        if (volumeChartInstance) volumeChartInstance.destroy();
        
        const labels = [...new Set(volList.map(v => new Date(v.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })))];
        const muscles = [...new Set(volList.map(v => v.muscle_group))];
        
        const datasets = muscles.map((m, idx) => {
            const colors = ['rgba(236,72,153,0.85)', 'rgba(6,182,212,0.85)', 'rgba(234,179,8,0.85)', 'rgba(139,92,246,0.85)'];
            const borderColors = ['#ec4899', '#06b6d4', '#eab308', '#8b5cf6'];
            return {
                label: m,
                data: labels.map(label => {
                    const dayRecords = volList.filter(v => {
                        const dateStr = new Date(v.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
                        return dateStr === label && v.muscle_group === m;
                    });
                    return dayRecords.reduce((sum, r) => sum + parseFloat(r.volume), 0);
                }),
                backgroundColor: colors[idx % colors.length],
                borderColor: borderColors[idx % borderColors.length],
                borderWidth: 1.5,
                borderRadius: 4
            };
        });

        volumeChartInstance = new Chart(volCtx, {
            type: 'bar',
            data: { labels, datasets },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { color: '#94a3b8', font: { family: 'Outfit', size: 11 } }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(20,20,28,0.95)',
                        borderColor: 'rgba(99,102,241,0.2)',
                        borderWidth: 1
                    }
                },
                scales: {
                    x: { stacked: true, grid: { display: false }, ticks: { color: '#4b5563' } },
                    y: { stacked: true, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#4b5563' } }
                }
            }
        });
    }

    // 4. Render 1RM Chart
    if (typeof Chart !== 'undefined' && onermCtx) {
        if (onermChartInstance) onermChartInstance.destroy();
        const onermLabels = [...new Set(onermList.map(v => new Date(v.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })))];
        const exercises = [...new Set(onermList.map(v => v.exercise))];

        const onermDatasets = exercises.map((ex, i) => {
            const colors = ['#39ff14', '#00f3ff', '#ffb700'];
            return {
                label: ex,
                data: onermLabels.map(label => {
                    const record = onermList.find(v => {
                        const dateStr = new Date(v.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
                        return dateStr === label && v.exercise === ex;
                    });
                    return record ? record.estimated_1rm : null;
                }),
                borderColor: colors[i % colors.length],
                backgroundColor: colors[i % colors.length] + '15',
                borderWidth: 2.5,
                tension: 0.3,
                spanGaps: true,
                pointBackgroundColor: colors[i % colors.length],
                pointRadius: 4,
                pointHoverRadius: 6,
                showLine: true
            };
        });

        onermChartInstance = new Chart(onermCtx, {
            type: 'line',
            data: { labels: onermLabels, datasets: onermDatasets },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { color: '#94a3b8', font: { family: 'Outfit', size: 11 } }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(20,20,28,0.95)',
                        borderColor: 'rgba(99,102,241,0.2)',
                        borderWidth: 1
                    }
                },
                scales: {
                    x: { grid: { display: false }, ticks: { color: '#4b5563' } },
                    y: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#4b5563' } }
                }
            }
        });
    }
}

function escapeHTML(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function formatTime(seconds) {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
}

let activeVideoCallInstance = null;

function setupSocketIO(subscription) {
    if (typeof io === 'undefined' || !subscription) return;
    
    // Connect to server - always point to port 5000 if we're on dev server
    const serverUrl = window.location.port === '3000' || window.location.port === '8080'
        ? `http://${window.location.hostname}:5000` 
        : `http://${window.location.hostname}:${window.location.port || '5000'}`;
    
    if (!socket) {
        socket = io(serverUrl, { transports: ['polling', 'websocket'] });
    }
    
    activeTrainerRoom = `trainer_${subscription.trainer_id}_client_${subscription.client_id}`;
    
    socket.emit('join_room', activeTrainerRoom);
    socket.emit('get_history', activeTrainerRoom);

    // Remove existing event listeners to prevent duplicate triggers
    socket.off('receive_message');
    socket.off('message_history');

    socket.on('message_history', (msgs) => {
        const container = document.getElementById('chatMessages');
        if (!container) return;
        const user = JSON.parse(localStorage.getItem('user')) || {};
        if (!msgs || msgs.length === 0) {
            container.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-muted)">No messages yet. Say hi to your trainer!</div>';
            return;
        }
        container.innerHTML = msgs.map(m => {
            const isMe = m.sender_id === user.id;
            const senderLabel = isMe ? 'You' : escapeHTML(subscription.trainer_name || 'Trainer');
            return `<div class="msg-bubble ${isMe ? 'outgoing' : 'incoming'}">
                <small style="opacity:0.6;display:block;margin-bottom:3px;font-size:0.72rem">${senderLabel}</small>
                ${escapeHTML(m.message)}
            </div>`;
        }).join('');
        container.scrollTop = container.scrollHeight;
    });

    socket.on('receive_message', (data) => {
        const msgContainer = document.getElementById('chatMessages');
        if (!msgContainer) return;
        const user = JSON.parse(localStorage.getItem('user')) || {};
        const isMe = data.sender_id === user.id;
        const senderLabel = isMe ? 'You' : escapeHTML(subscription.trainer_name || data.sender_name || 'Trainer');
        
        const msgHtml = `
            <div class="msg-bubble ${isMe ? 'outgoing' : 'incoming'}">
                <small style="opacity:0.6;display:block;margin-bottom:4px;font-size:0.75rem">${senderLabel}</small>
                ${escapeHTML(data.message)}
            </div>
        `;
        msgContainer.insertAdjacentHTML('beforeend', msgHtml);
        msgContainer.scrollTop = msgContainer.scrollHeight;
    });

    // Replace form to clear any old submit handlers
    const oldForm = document.getElementById('chatForm');
    if (oldForm) {
        const newForm = oldForm.cloneNode(true);
        oldForm.parentNode.replaceChild(newForm, oldForm);

        newForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const input = document.getElementById('chatInput');
            if (input && input.value.trim() !== '') {
                const user = JSON.parse(localStorage.getItem('user')) || {};
                socket.emit('send_message', {
                    room: activeTrainerRoom,
                    sender_id: user.id,
                    sender_name: user.name || 'User',
                    message: input.value.trim()
                });
                input.value = '';
            }
        });
    }

    // ── Video Call ──
    if (typeof VideoCall !== 'undefined') {
        if (!activeVideoCallInstance) {
            activeVideoCallInstance = new VideoCall(socket, {
                onCallStart: () => {
                    document.getElementById('chatInterface')?.classList.add('hidden');
                },
                onCallEnd: () => {
                    document.getElementById('chatInterface')?.classList.remove('hidden');
                }
            });
            const btnCall = document.getElementById('btnStartVideoCall');
            if (btnCall) {
                const newBtn = btnCall.cloneNode(true);
                btnCall.parentNode.replaceChild(newBtn, btnCall);
                newBtn.addEventListener('click', () => {
                    activeVideoCallInstance.startCall();
                });
            }
        }
        activeVideoCallInstance.setRoom(activeTrainerRoom);
    }
}

function setupAILogic() {
    const toggleBtn = document.getElementById('aiToggleBtn');
    const panel = document.getElementById('aiChatPanel');
    const form = document.getElementById('aiForm');
    const input = document.getElementById('aiInput');
    const msgs = document.getElementById('aiMessages');
    const btnVoice = document.getElementById('btnVoiceCommand');

    let isRecording = false;
    let recognition = null;
    let synth = window.speechSynthesis;

    // Setup Web Speech API
    if ('webkitSpeechRecognition' in window) {
        recognition = new webkitSpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = false;

        recognition.onstart = () => {
            isRecording = true;
            btnVoice.style.color = 'var(--error)';
            btnVoice.style.borderColor = 'var(--error)';
            input.placeholder = "Listening...";
        };

        recognition.onresult = (event) => {
            const transcript = event.results[0][0].transcript;
            input.value = transcript;
            form.dispatchEvent(new Event('submit'));
        };

        recognition.onerror = (event) => {
            console.error(event.error);
            btnVoice.style.color = '';
            btnVoice.style.borderColor = '';
            input.placeholder = "Ask AI...";
            showToast('Voice recognition failed', 'error');
        };

        recognition.onend = () => {
            isRecording = false;
            btnVoice.style.color = '';
            btnVoice.style.borderColor = '';
            input.placeholder = "Ask AI...";
        };

        btnVoice.addEventListener('click', () => {
            if (isRecording) {
                recognition.stop();
            } else {
                recognition.start();
            }
        });
    } else {
        btnVoice.style.display = 'none'; // Hide if not supported
    }

    const speak = (text) => {
        if (synth && synth.speaking) {
            synth.cancel();
        }
        const utterThis = new SpeechSynthesisUtterance(text);
        utterThis.rate = 1.0;
        synth.speak(utterThis);
    };

    toggleBtn.addEventListener('click', () => {
        panel.classList.toggle('hidden');
    });

    form.addEventListener('submit', (e) => {
        e.preventDefault();
        sendAI();
    });

    document.getElementById('btnSendAI')?.addEventListener('click', sendAI);

    async function sendAI() {
        const text = input.value.trim();
        if (!text) return;

        // User message
        msgs.insertAdjacentHTML('beforeend', `<div class="ai-msg user">${text}</div>`);
        input.value = '';
        msgs.scrollTop = msgs.scrollHeight;

        // Insert typing indicator
        const typingId = 'fitbot-typing-' + Date.now();
        msgs.insertAdjacentHTML('beforeend', `<div class="ai-msg bot" id="${typingId}"><i class="fa-solid fa-spinner fa-spin"></i> FitBot is thinking...</div>`);
        msgs.scrollTop = msgs.scrollHeight;

        try {
            const data = await ApiService.chatWithAI(text);
            const typingIndicator = document.getElementById(typingId);
            if (typingIndicator) typingIndicator.remove();

            msgs.insertAdjacentHTML('beforeend', `<div class="ai-msg bot">${data.reply}</div>`);
            msgs.scrollTop = msgs.scrollHeight;
            speak(data.reply); // Make the AI speak!
        } catch (error) {
            const typingIndicator = document.getElementById(typingId);
            if (typingIndicator) typingIndicator.remove();
            
            const errorMsg = "Oops, I had trouble reaching my neural network. Please try again in a moment.";
            msgs.insertAdjacentHTML('beforeend', `<div class="ai-msg bot" style="color:var(--error);">${errorMsg}</div>`);
            msgs.scrollTop = msgs.scrollHeight;
            speak(errorMsg);
        }
    } // end sendAI
} // end setupAILogic

function setupDashboardListeners() {
    // Profile image preview handling (Base64)
    document.getElementById('profileImageInput')?.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (e) => {
                document.getElementById('profileImagePreview').src = e.target.result;
            };
            reader.readAsDataURL(file);
        }
    });

    // Profile form
    document.getElementById('profileForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const name = document.getElementById('profileName').value.trim();
        const age = Number(document.getElementById('profileAge').value);
        const height = Number(document.getElementById('profileHeight').value);
        const weight = Number(document.getElementById('profileWeight').value);
        const goalWeight = Number(document.getElementById('profileGoalWeight').value);
        const primaryGoal = document.getElementById('profileGoal').value;
        const profileImage = document.getElementById('profileImagePreview').src;

        if (!name) {
            showToast('Name is required', 'error');
            return;
        }
        if (age && (age < 1 || age > 120)) {
            showToast('Age must be between 1 and 120', 'error');
            return;
        }
        if (height && (height < 30 || height > 300)) {
            showToast('Height must be between 30 and 300 cm', 'error');
            return;
        }
        if (weight && (weight < 10 || weight > 500)) {
            showToast('Weight must be between 10 and 500 kg', 'error');
            return;
        }
        if (goalWeight && (goalWeight < 10 || goalWeight > 500)) {
            showToast('Goal weight must be between 10 and 500 kg', 'error');
            return;
        }

        const data = {
            name,
            age: age || null,
            height: height || null,
            weight: weight || null,
            goal_weight: goalWeight || null,
            primary_goal: primaryGoal,
            profile_image: profileImage // Send base64
        };

        try {
            await ApiService.updateProfile(data);
            showToast('Profile Updated Successfully', 'success');
            
            // Sync current user info in local storage and display
            const user = JSON.parse(localStorage.getItem('user')) || {};
            user.name = name;
            localStorage.setItem('user', JSON.stringify(user));
            const userNameDisplay = document.getElementById('userNameDisplay');
            if (userNameDisplay) userNameDisplay.textContent = name;
            
            await loadProfileData(); // reload stats
        } catch (error) {}
    });

    const workoutForm = document.getElementById('workoutForm');
    if (workoutForm) {
        workoutForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const data = {
                exercise_id: document.getElementById('exerciseSelect').value,
                date: document.getElementById('workoutDate').value,
                sets: document.getElementById('workoutSets').value,
                reps: document.getElementById('workoutReps').value,
            };
            try {
                await ApiService.addWorkout(data);
                showToast('Workout added successfully', 'success');
                workoutForm.reset();
                loadDashboardData();
            } catch (error) {}
        });
    }

    const progressForm = document.getElementById('progressForm');
    if (progressForm) {
        progressForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const data = {
                date: document.getElementById('progressDate').value,
                weight: document.getElementById('progressWeight').value,
                calories: document.getElementById('progressCalories').value,
                notes: document.getElementById('progressNotes').value,
            };
            try {
                await ApiService.addProgress(data);
                showToast('Progress logged successfully', 'success');
                progressForm.reset();
                loadDashboardData();
            } catch (error) {}
        });
    }

    // Navigation
    const navLinks = document.querySelectorAll('.nav-links a');
    const sections = document.querySelectorAll('.content-section');
    navLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            navLinks.forEach(l => l.classList.remove('active'));
            link.classList.add('active');
            const targetId = link.getAttribute('data-target');
            document.getElementById('pageTitle').textContent = link.textContent.trim();
            sections.forEach(sec => sec.classList.toggle('active', sec.id === targetId));

            if (targetId === 'nutrition') {
                const dateInput = document.getElementById('nutritionDate');
                const date = (dateInput && dateInput.value) || new Date().toISOString().split('T')[0];
                loadNutritionData(date);
            } else if (targetId === 'ai-planner') {
                loadActivePlan();
            }
        });
    });

    // AI Generator
    const btnGen = document.getElementById('btnGenerateAI');
    if (btnGen) {
        btnGen.addEventListener('click', () => {
            const aiPlannerLink = document.querySelector('[data-target="ai-planner"]');
            if (aiPlannerLink) {
                aiPlannerLink.click();
            }
        });
    }
    // Close sidebar on nav link click (mobile)
    document.querySelectorAll('.nav-links a').forEach(link => {
        link.addEventListener('click', () => {
            const sidebar = document.querySelector('.sidebar');
            const overlay = document.getElementById('sidebarOverlay');
            if (window.innerWidth <= 768) {
                sidebar?.classList.remove('open');
                overlay?.classList.add('hidden');
            }
        });
    });

    // Nutrition tracker form listeners
    const nutritionDate = document.getElementById('nutritionDate');
    if (nutritionDate) {
        nutritionDate.addEventListener('change', (e) => {
            loadNutritionData(e.target.value);
        });
    }

    const manualMealForm = document.getElementById('manualMealForm');
    if (manualMealForm) {
        manualMealForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const date = document.getElementById('nutritionDate').value;
            const data = {
                date,
                name: document.getElementById('mealNameInput').value,
                calories: Number(document.getElementById('mealCal').value) || 0,
                protein: Number(document.getElementById('mealProtein').value) || 0,
                carbs: Number(document.getElementById('mealCarbs').value) || 0,
                fats: Number(document.getElementById('mealFats').value) || 0
            };
            try {
                await ApiService.addMeal(data);
                showToast('Meal logged successfully', 'success');
                manualMealForm.reset();
                loadNutritionData(date);
            } catch (error) {}
        });
    }

    const aiLogForm = document.getElementById('aiLogForm');
    if (aiLogForm) {
        aiLogForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const date = document.getElementById('nutritionDate').value;
            const desc = document.getElementById('aiLogInput').value.trim();
            if (!desc) return;

            showLoader();
            try {
                const estimated = await ApiService.estimateMealMacros(desc);
                await ApiService.addMeal({
                    date,
                    name: estimated.name || desc,
                    calories: estimated.calories,
                    protein: estimated.protein,
                    carbs: estimated.carbs,
                    fats: estimated.fats
                });
                showToast(`Logged: ${estimated.name} (${estimated.calories} kcal)`, 'success');
                document.getElementById('aiLogInput').value = '';
                loadNutritionData(date);
            } catch (error) {
                showToast('Failed to estimate macros. Use manual entry.', 'error');
            } finally {
                hideLoader();
            }
        });
    }


    // Live Workout Mode Logic
    const btnStart = document.getElementById('btnStartLive');
    const prePanel = document.getElementById('preWorkoutPanel');
    const awPanel = document.getElementById('activeWorkoutPanel');
    const liveSelect = document.getElementById('liveWorkoutSelect');
    const awTimer = document.getElementById('awTimer');
    const awTimerLabel = document.getElementById('awTimerLabel');

    if (btnStart) {
        btnStart.addEventListener('click', () => {
            if(!liveSelect.value) {
                showToast('Select an exercise first!', 'warning');
                return;
            }
            prePanel.classList.add('hidden');
            awPanel.classList.remove('hidden');
            document.getElementById('awExerciseName').textContent = liveSelect.options[liveSelect.selectedIndex].text;
            
            secondsElapsed = 0;
            awTimerLabel.textContent = "Workout Active";
            awTimer.style.color = 'var(--neon-cyan)';
            if(activeTimer) clearInterval(activeTimer);
            activeTimer = setInterval(() => {
                secondsElapsed++;
                awTimer.textContent = formatTime(secondsElapsed);
            }, 1000);
        });
    }

    document.getElementById('btnEndWorkout')?.addEventListener('click', () => {
        clearInterval(activeTimer);
        prePanel.classList.remove('hidden');
        awPanel.classList.add('hidden');
        showToast('Workout Ended. Great job!', 'success');
        loadDashboardData();
        loadAdvancedAnalytics();
    });

    let restTimerInterval = null;
    document.getElementById('btnLogSet')?.addEventListener('click', async () => {
        const weight = document.getElementById('awWeight').value;
        const reps = document.getElementById('awReps').value;
        if (!weight || !reps) return showToast('Enter weight and reps', 'warning');
        
        try {
            await ApiService.addWorkout({
                exercise_id: liveSelect.value,
                date: new Date().toISOString().split('T')[0],
                sets: 1, reps, weight_used: weight, rpe: 8, rest_time_seconds: 0
            });
            showToast('Set Logged!', 'success');
            document.getElementById('awReps').value = '';
            
            clearInterval(activeTimer);
            let restSeconds = 90;
            awTimerLabel.textContent = "REST";
            awTimer.style.color = 'var(--neon-magenta)';
            
            if(restTimerInterval) clearInterval(restTimerInterval);
            restTimerInterval = setInterval(() => {
                restSeconds--;
                awTimer.textContent = formatTime(restSeconds);
                if (restSeconds <= 0) {
                    clearInterval(restTimerInterval);
                    showToast('Rest is over! Get back to it!', 'warning');
                    secondsElapsed = 0;
                    awTimerLabel.textContent = "Workout Active";
                    awTimer.style.color = 'var(--neon-cyan)';
                    activeTimer = setInterval(() => {
                        secondsElapsed++;
                        awTimer.textContent = formatTime(secondsElapsed);
                    }, 1000);
                }
            }, 1000);
        } catch(err) {}
    });

    document.getElementById('btnSkipRest')?.addEventListener('click', () => {
        if(restTimerInterval) clearInterval(restTimerInterval);
        secondsElapsed = 0;
        awTimerLabel.textContent = "Workout Active";
        awTimer.style.color = 'var(--neon-cyan)';
        if(activeTimer) clearInterval(activeTimer);
        activeTimer = setInterval(() => {
            secondsElapsed++;
            awTimer.textContent = formatTime(secondsElapsed);
        }, 1000);
    });

    // Mock Video Call logic
    document.getElementById('btnStartVideoCall')?.addEventListener('click', () => {
        document.getElementById('chatInterface').classList.add('hidden');
        document.getElementById('videoCallInterface').classList.remove('hidden');
        
        let videoSeconds = 0;
        const vTimer = document.getElementById('videoTimer');
        setInterval(() => {
            videoSeconds++;
            vTimer.textContent = formatTime(videoSeconds);
        }, 1000);
        showToast('Connecting to trainer via Secure WebRTC...', 'success');
    });

    document.getElementById('btnEndCall')?.addEventListener('click', () => {
        document.getElementById('videoCallInterface').classList.add('hidden');
        document.getElementById('chatInterface').classList.remove('hidden');
        showToast('Video call ended.', 'warning');
    });

    // AI Planner Generate Plan handler
    const aiPlannerForm = document.getElementById('aiPlannerForm');
    if (aiPlannerForm) {
        aiPlannerForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const goal = document.getElementById('aiPlannerGoal').value;
            const days = Number(document.getElementById('aiPlannerDays').value) || 3;
            const level = document.getElementById('aiPlannerLevel').value;

            const loader = document.getElementById('aiPlannerLoader');
            const loaderText = document.getElementById('aiPlannerLoaderText');
            
            if (loader && loaderText) {
                loader.classList.remove('hidden');
                loader.style.display = 'flex';
                
                const steps = [
                    "Analyzing physical metrics...",
                    "Checking available equipment...",
                    "Consulting expert trainer data...",
                    "Structuring customized training days...",
                    "Injecting scientific overload thresholds..."
                ];
                
                let stepIdx = 0;
                loaderText.textContent = steps[stepIdx++];
                const interval = setInterval(() => {
                    if (stepIdx < steps.length) {
                        loaderText.textContent = steps[stepIdx];
                        stepIdx++;
                    }
                }, 900);

                try {
                    await ApiService.request('/generator/generate', 'POST', { goal, days, level });
                    clearInterval(interval);
                    loaderText.textContent = "AI Program composed successfully!";
                    showToast('🎉 AI Workout Plan Generated!', 'success');
                    
                    setTimeout(async () => {
                        loader.classList.add('hidden');
                        loader.style.display = 'none';
                        await loadActivePlan();
                    }, 1200);
                } catch (error) {
                    clearInterval(interval);
                    loader.classList.add('hidden');
                    loader.style.display = 'none';
                    showToast('Failed to compose plan. Verify your Gemini API key.', 'error');
                }
            }
        });
    }
}

// Make globally available
window.subscribeTrainer = async (id) => {
    try {
        await ApiService.subscribeToTrainer(id);
        showToast('🎉 Successfully Subscribed! Opening chat...', 'success');
        // Reload trainer cards + subscription data in place
        await loadTrainersAndSubscription();
        // Navigate to Chat & Video section
        setTimeout(() => {
            const chatLink = document.querySelector('[data-target="trainer-chat"]');
            if (chatLink) {
                chatLink.click();
            }
        }, 1000);
    } catch (e) {
        showToast('Failed to subscribe. Try again.', 'error');
    }
};

window.deleteWorkout = async (id) => {
    if(confirm('Are you sure you want to delete this workout?')) {
        try {
            await ApiService.deleteWorkout(id);
            showToast('Workout removed', 'success');
            loadDashboardData();
        } catch (error) {}
    }
};

window.deleteProgress = async (id) => {
    if(confirm('Are you sure you want to delete this log?')) {
        try {
            await ApiService.deleteProgress(id);
            showToast('Log removed', 'success');
            loadDashboardData();
        } catch (error) {}
    }
};

let macroChartInstance = null;

async function loadNutritionData(date) {
    try {
        const [mealsRes, profile] = await Promise.all([
            ApiService.getMeals(date),
            ApiService.getProfile()
        ]);
        
        let targetCalories = profile.target_calories;
        let targetProtein = profile.target_protein;
        let targetCarbs = profile.target_carbs;
        let targetFats = profile.target_fats;
        
        // If targets are unset or using the standard default of 2000, calculate dynamically based on profile
        if ((!targetCalories || targetCalories === 2000) && profile.weight && profile.height && profile.age) {
            const calculated = calculateTargetMacros(profile);
            targetCalories = calculated.calories;
            targetProtein = calculated.protein;
            targetCarbs = calculated.carbs;
            targetFats = calculated.fats;
        } else {
            // Fallback hardcoded defaults if profile is incomplete
            targetCalories = targetCalories || 2000;
            targetProtein = targetProtein || 150;
            targetCarbs = targetCarbs || 200;
            targetFats = targetFats || 65;
        }
        
        renderNutrition(mealsRes.meals || [], {
            calories: targetCalories,
            protein: targetProtein,
            carbs: targetCarbs,
            fats: targetFats
        });
    } catch (err) {
        console.error('Failed to load nutrition data', err);
    }
}

function calculateTargetMacros(profile) {
    let weight = Number(profile.weight);
    let height = Number(profile.height);
    let age = Number(profile.age);
    const goal = profile.primary_goal || 'hypertrophy';
    
    // Clamp to reasonable ranges to prevent layout breaking or crazy large values
    if (isNaN(weight) || weight < 10 || weight > 500) weight = 75;
    if (isNaN(height) || height < 30 || height > 300) height = 170;
    if (isNaN(age) || age < 1 || age > 120) age = 25;
    
    // Mifflin-St Jeor unisex baseline BMR
    const bmr = (10 * weight) + (6.25 * height) - (5 * age);
    
    // Total Energy Expenditure with light active multiplier (1.375)
    let tdee = Math.round(bmr * 1.375);
    
    // Adjust target based on fitness goal
    if (goal === 'weight_loss') {
        tdee -= 500; // Deficit
    } else if (goal === 'hypertrophy' || goal === 'strength') {
        tdee += 300; // Surplus
    }
    
    tdee = Math.max(tdee, 1200); // Safeguard minimum intake

    // Protein: 2.0g per kg for muscle building/deficit, 1.6g for endurance/weight loss
    let proteinMult = 2.0;
    if (goal === 'weight_loss') proteinMult = 2.2;
    if (goal === 'endurance') proteinMult = 1.6;
    
    const protein = Math.round(weight * proteinMult);
    
    // Fats: 25% of total energy
    const fats = Math.round((tdee * 0.25) / 9);
    
    // Carbs: Remaining caloric balance
    const proteinCal = protein * 4;
    const fatsCal = fats * 9;
    const carbs = Math.max(Math.round((tdee - proteinCal - fatsCal) / 4), 50);

    return {
        calories: tdee,
        protein,
        carbs,
        fats
    };
}

function renderNutrition(meals, targets) {
    // 1. Calculate totals
    let totalCal = 0;
    let totalProtein = 0;
    let totalCarbs = 0;
    let totalFats = 0;
    
    meals.forEach(m => {
        totalCal += Number(m.calories) || 0;
        totalProtein += Number(m.protein) || 0;
        totalCarbs += Number(m.carbs) || 0;
        totalFats += Number(m.fats) || 0;
    });
    
    totalProtein = Math.round(totalProtein * 10) / 10;
    totalCarbs = Math.round(totalCarbs * 10) / 10;
    totalFats = Math.round(totalFats * 10) / 10;

    // 2. Update UI values
    document.getElementById('nutriCalVal').textContent = `${totalCal} / ${targets.calories} kcal`;
    document.getElementById('nutriProteinVal').textContent = `${totalProtein}g / ${targets.protein}g`;
    document.getElementById('nutriCarbsVal').textContent = `${totalCarbs}g / ${targets.carbs}g`;
    document.getElementById('nutriFatsVal').textContent = `${totalFats}g / ${targets.fats}g`;

    // 3. Update Progress Bars
    const pctCal = Math.min((totalCal / targets.calories) * 100, 100);
    const pctProtein = Math.min((totalProtein / targets.protein) * 100, 100);
    const pctCarbs = Math.min((totalCarbs / targets.carbs) * 100, 100);
    const pctFats = Math.min((totalFats / targets.fats) * 100, 100);

    document.getElementById('nutriCalBar').style.width = `${pctCal}%`;
    document.getElementById('nutriProteinBar').style.width = `${pctProtein}%`;
    document.getElementById('nutriCarbsBar').style.width = `${pctCarbs}%`;
    document.getElementById('nutriFatsBar').style.width = `${pctFats}%`;

    // 4. Render Meals List
    const list = document.getElementById('loggedMealsList');
    if (list) {
        if (meals.length === 0) {
            list.innerHTML = '<p class="text-muted" style="padding: 10px;">No meals logged for this date.</p>';
        } else {
            list.innerHTML = meals.map(m => `
                <div class="list-item">
                    <div class="item-main">
                        <div class="item-title"><i class="fa-solid fa-cookie" style="color:var(--neon-green);margin-right:8px;font-size:0.85rem"></i>${m.name}</div>
                        <div class="item-sub">${m.calories} kcal · P: ${m.protein}g · C: ${m.carbs}g · F: ${m.fats}g</div>
                    </div>
                    <button class="item-action" onclick="deleteMeal(${m.id})" title="Remove"><i class="fa-solid fa-trash"></i></button>
                </div>
            `).join('');
        }
    }

    // 5. Update Macro Doughnut Chart
    renderMacroChart(totalProtein, totalCarbs, totalFats);
}

function renderMacroChart(protein, carbs, fats) {
    const canvas = document.getElementById('macroDoughnutChart');
    const msg = document.getElementById('emptyMacroChartMsg');
    
    if (!canvas) return;

    if (protein === 0 && carbs === 0 && fats === 0) {
        canvas.style.display = 'none';
        if (msg) msg.style.display = 'block';
        return;
    }

    canvas.style.display = 'block';
    if (msg) msg.style.display = 'none';

    if (macroChartInstance) {
        macroChartInstance.destroy();
    }

    if (typeof Chart !== 'undefined') {
        const ctx = canvas.getContext('2d');
        macroChartInstance = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['Protein (g)', 'Carbs (g)', 'Fats (g)'],
                datasets: [{
                    data: [protein, carbs, fats],
                    backgroundColor: ['#06b6d4', '#eab308', '#ec4899'],
                    borderColor: 'rgba(255,255,255,0.05)',
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: {
                            color: '#94a3b8',
                            font: { family: 'Outfit', size: 12 }
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(20,20,28,0.95)',
                        borderColor: 'rgba(99,102,241,0.2)',
                        borderWidth: 1
                    }
                },
                cutout: '65%'
            }
        });
    }
}

window.deleteMeal = async (id) => {
    if (confirm('Are you sure you want to delete this meal entry?')) {
        try {
            await ApiService.deleteMeal(id);
            showToast('Meal deleted', 'success');
            const date = document.getElementById('nutritionDate').value;
            loadNutritionData(date);
        } catch (error) {}
    }
};

// ── AI PLANNER UI RENDERING & ACTION COUPLING ──

function renderActiveAIPlan(plan) {
    const activeBox = document.getElementById('aiPlannerActiveBox');
    const emptyState = document.getElementById('aiActivePlanEmpty');
    const titleEl = document.getElementById('aiActivePlanTitle');
    const grid = document.getElementById('aiActivePlanDaysGrid');

    if (!activeBox || !emptyState || !titleEl || !grid) return;

    if (!plan) {
        emptyState.style.display = 'block';
        titleEl.textContent = 'No Active Program';
        grid.style.display = 'none';
        return;
    }

    emptyState.style.display = 'none';
    titleEl.textContent = plan.plan_name;
    grid.style.display = 'grid';
    grid.classList.remove('hidden');

    // Group exercises by day_number
    const grouped = {};
    if (plan.exercises && Array.isArray(plan.exercises)) {
        plan.exercises.forEach(ex => {
            const day = ex.day_number || 1;
            if (!grouped[day]) grouped[day] = [];
            grouped[day].push(ex);
        });
    }

    let gridHtml = '';
    const dayNames = [
        'Day 1: Upper Body Focus', 
        'Day 2: Lower Body Focus', 
        'Day 3: Core & Cardio', 
        'Day 4: Push / Pull Split', 
        'Day 5: Full Body Conditioning'
    ];
    
    const days = Object.keys(grouped).sort((a, b) => Number(a) - Number(b));

    days.forEach(day => {
        const exercises = grouped[day];
        const label = dayNames[day - 1] || `Day ${day} Routine`;

        gridHtml += `
            <div class="glass-panel" style="padding:20px; display:flex; flex-direction:column; gap:16px; border-color: rgba(99, 102, 241, 0.25); position:relative; overflow:hidden;">
                <div class="stat-card-glow" style="background:var(--neon-cyan); opacity:0.04;"></div>
                <h4 style="color:var(--neon-cyan); margin:0; font-size:1.05rem; display:flex; align-items:center; gap:8px; font-weight:700;">
                    <i class="fa-solid fa-calendar-day"></i> ${label}
                </h4>
                <div style="display:flex; flex-direction:column; gap:10px;">
                    ${exercises.map(ex => `
                        <div class="list-item" style="padding:10px 14px; border-radius:8px; background:rgba(255,255,255,0.015); border:1px solid rgba(255,255,255,0.03); display:flex; justify-content:space-between; align-items:center;">
                            <div>
                                <div style="font-weight:600; font-size:0.9rem; color:var(--text-primary);">${ex.name}</div>
                                <div style="color:var(--text-muted); font-size:0.75rem; margin-top:2px;">${ex.muscle_group}</div>
                            </div>
                            <div style="display:flex; align-items:center; gap:6px;">
                                <span class="badge badge-purple" style="font-size:0.7rem; padding:4px 8px;">${ex.target_sets} Sets</span>
                                <span class="badge badge-cyan" style="font-size:0.7rem; padding:4px 8px;">${ex.target_reps} Reps</span>
                            </div>
                        </div>
                    `).join('')}
                </div>
                <button class="btn-success" onclick="startLiveWorkoutForDay(${day})" style="margin-top:auto; font-size:0.85rem; padding:10px 14px; display:inline-flex; align-items:center; justify-content:center; gap:8px; border:none; width:100%;">
                    <i class="fa-solid fa-play"></i> Start Day ${day} Session
                </button>
            </div>
        `;
    });

    grid.innerHTML = gridHtml;
}

window.startLiveWorkoutForDay = (day) => {
    if (!activePlanData || !activePlanData.exercises) return;

    const dayExercises = activePlanData.exercises.filter(ex => ex.day_number === day);
    if (dayExercises.length === 0) return;

    const firstEx = dayExercises[0];

    // Navigate to Live Workout Tab
    const liveWorkoutLink = document.querySelector('[data-target="active-workout"]');
    if (liveWorkoutLink) {
        liveWorkoutLink.click();
    }

    // Set first exercise in dropdown
    const select = document.getElementById('liveWorkoutSelect');
    if (select) {
        select.value = firstEx.exercise_id;
        select.dispatchEvent(new Event('change'));
    }

    // Prepopulate sets/reps
    const weightInput = document.getElementById('awWeight');
    const repsInput = document.getElementById('awReps');
    if (repsInput) {
        repsInput.value = firstEx.target_reps || 10;
        repsInput.placeholder = firstEx.target_reps || 10;
    }
    if (weightInput) {
        weightInput.value = '';
    }

    showToast(`Loaded ${firstEx.name} for Day ${day} Live Session!`, 'success');
};


