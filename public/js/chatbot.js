// WanderLust Next-Gen Intelligent AI Travel Assistant
class WanderlustChatbot {
    constructor() {
        this.isOpen = false;
        this.voiceEnabled = false;
        this.recognition = null;
        this.isRecording = false;
        this.init();
    }

    init() {
        // Prevent duplicate initialization
        if (document.getElementById('chatWindow')) return;

        // Build advanced chatbot DOM
        const chatbotHTML = `
            <div class="chat-bot-container">
                <button class="chat-bot-button" id="chatToggleBtn" title="Chat with WanderLust AI">
                    <i class="fa-solid fa-headset"></i>
                    <span class="chat-badge-pulse" title="AI Online"></span>
                </button>
                <div class="chat-bot-window" id="chatWindow">
                    <!-- Header -->
                    <div class="chat-header">
                        <div class="chat-header-title">
                            <span class="chat-status-dot"></span>
                            <span>WanderLust AI</span>
                        </div>
                        <div class="chat-header-actions">
                            <button class="chat-header-btn" id="chatVoiceToggle" title="Toggle AI Voice Response">
                                <i class="fa-solid fa-volume-xmark" id="voiceToggleIcon"></i>
                            </button>
                            <button class="chat-header-btn" id="chatResetBtn" title="Clear Conversation">
                                <i class="fa-solid fa-rotate-right"></i>
                            </button>
                            <button class="chat-header-btn" id="chatCloseBtn" title="Close chat">
                                <i class="fa-solid fa-xmark"></i>
                            </button>
                        </div>
                    </div>

                    <!-- Voice Banner -->
                    <div class="chat-listening-banner" id="chatListeningBanner">
                        <span><span class="listening-pulse-dot me-2"></span> Listening to your voice (English / Hindi)...</span>
                        <button type="button" class="btn-close btn-close-white small" id="stopRecordingBtn" style="font-size:0.6rem;"></button>
                    </div>

                    <!-- Messages Stream -->
                    <div class="chat-messages" id="chatMessages">
                        <div class="message bot-message">
                            <strong>Namaste! 🙏</strong> I'm your WanderLust AI Travel Companion.<br><br>
                            I can help you:
                            <ul class="mb-1 ps-3 mt-1" style="font-size: 0.82rem;">
                                <li>Find verified hotels & hostels across <strong>Goa, Jaipur, Manali, Udaipur, Mumbai & Kerala</strong></li>
                                <li>Compare regional stays side-by-side with our <strong>Comparison Matrix</strong></li>
                                <li>Help with <strong>Razorpay bookings, taxes & 1-click refunds</strong></li>
                            </ul>
                            Speak into the mic or click a suggestion below!
                        </div>
                    </div>

                    <!-- Quick Suggestions -->
                    <div class="chat-options-container" id="chatOptions">
                        <button class="chat-option-button" data-query="Hotels in Goa">🏖️ Goa Stays</button>
                        <button class="chat-option-button" data-query="Compare Jaipur Havelis">🏰 Compare Jaipur</button>
                        <button class="chat-option-button" data-query="Manali Mountain Cabins">🏔️ Manali Cabins</button>
                        <button class="chat-option-button" data-query="Hostels under 1000">💰 Hostels &lt; ₹1000</button>
                        <button class="chat-option-button" data-query="Udaipur Lake Palaces">🌅 Udaipur Palaces</button>
                        <button class="chat-option-button" data-query="How does payment and booking work?">💳 Payment Help</button>
                    </div>

                    <!-- Input Bar with Mic -->
                    <form class="chat-input-bar" id="chatForm">
                        <input type="text" id="chatInput" placeholder="Ask anything (e.g. Goa sasta hotel, pool...)" autocomplete="off">
                        <button type="button" class="chat-mic-btn" id="chatMicBtn" title="Voice Search (Speak in Hindi or English)">
                            <i class="fa-solid fa-microphone"></i>
                        </button>
                        <button type="submit" class="chat-send-btn" title="Send message">
                            <i class="fa-solid fa-paper-plane" style="font-size: 0.85rem;"></i>
                        </button>
                    </form>
                </div>
            </div>
        `;

        document.body.insertAdjacentHTML('beforeend', chatbotHTML);

        // Cache elements
        this.toggleBtn = document.getElementById('chatToggleBtn');
        this.closeBtn = document.getElementById('chatCloseBtn');
        this.voiceToggle = document.getElementById('chatVoiceToggle');
        this.voiceToggleIcon = document.getElementById('voiceToggleIcon');
        this.resetBtn = document.getElementById('chatResetBtn');
        this.window = document.getElementById('chatWindow');
        this.messagesContainer = document.getElementById('chatMessages');
        this.optionsContainer = document.getElementById('chatOptions');
        this.form = document.getElementById('chatForm');
        this.input = document.getElementById('chatInput');
        this.micBtn = document.getElementById('chatMicBtn');
        this.listeningBanner = document.getElementById('chatListeningBanner');
        this.stopRecordingBtn = document.getElementById('stopRecordingBtn');

        // Setup Speech Recognition
        this.setupSpeechRecognition();

        // Event listeners
        if (this.toggleBtn) this.toggleBtn.addEventListener('click', () => this.toggleChat());
        if (this.closeBtn) this.closeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.toggleChat(false);
        });

        if (this.voiceToggle) {
            this.voiceToggle.addEventListener('click', () => {
                this.voiceEnabled = !this.voiceEnabled;
                if (this.voiceEnabled) {
                    this.voiceToggle.classList.add('active');
                    this.voiceToggleIcon.className = 'fa-solid fa-volume-high';
                    this.speakText("AI voice response enabled!");
                } else {
                    this.voiceToggle.classList.remove('active');
                    this.voiceToggleIcon.className = 'fa-solid fa-volume-xmark';
                    if (window.speechSynthesis) window.speechSynthesis.cancel();
                }
            });
        }

        if (this.resetBtn) {
            this.resetBtn.addEventListener('click', () => {
                this.messagesContainer.innerHTML = `
                    <div class="message bot-message">
                        <strong>Conversation cleared!</strong> How can I help you discover your next stay?
                    </div>
                `;
                this.updateOptions([
                    "Hotels in Goa", "Compare Jaipur Havelis", "Manali Cabins", "Hostels under ₹1000", "Payment Help"
                ]);
            });
        }

        if (this.form) {
            this.form.addEventListener('submit', (e) => {
                e.preventDefault();
                this.handleUserSubmit();
            });
        }

        // Delegate quick option clicks
        if (this.optionsContainer) {
            this.optionsContainer.addEventListener('click', (e) => {
                const btn = e.target.closest('.chat-option-button');
                if (btn) {
                    const query = btn.getAttribute('data-query') || btn.textContent.trim();
                    this.input.value = query;
                    this.handleUserSubmit();
                }
            });
        }

        // Voice mic click
        if (this.micBtn) {
            this.micBtn.addEventListener('click', () => this.toggleSpeechRecognition());
        }
        if (this.stopRecordingBtn) {
            this.stopRecordingBtn.addEventListener('click', () => this.stopSpeechRecognition());
        }
    }

    setupSpeechRecognition() {
        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRec) {
            if (this.micBtn) {
                this.micBtn.title = "Speech recognition not supported in this browser";
                this.micBtn.style.opacity = "0.5";
            }
            return;
        }

        this.recognition = new SpeechRec();
        this.recognition.continuous = false;
        this.recognition.interimResults = false;
        this.recognition.lang = 'en-IN'; // Recognizes Indian English and common Hindi names

        this.recognition.onstart = () => {
            this.isRecording = true;
            this.micBtn.classList.add('recording');
            this.listeningBanner.classList.add('active');
        };

        this.recognition.onresult = (event) => {
            const transcript = event.results[0][0].transcript;
            if (transcript) {
                this.input.value = transcript;
                this.handleUserSubmit();
            }
        };

        this.recognition.onerror = (err) => {
            console.warn("Speech recognition notice:", err.error);
            this.stopSpeechRecognition();
        };

        this.recognition.onend = () => {
            this.stopSpeechRecognition();
        };
    }

    toggleSpeechRecognition() {
        if (!this.recognition) {
            alert("Voice typing is supported in Google Chrome and Microsoft Edge.");
            return;
        }

        if (this.isRecording) {
            this.stopSpeechRecognition();
        } else {
            try {
                this.recognition.start();
            } catch (e) {
                console.warn("Speech recognition start:", e.message);
            }
        }
    }

    stopSpeechRecognition() {
        this.isRecording = false;
        if (this.micBtn) this.micBtn.classList.remove('recording');
        if (this.listeningBanner) this.listeningBanner.classList.remove('active');
        if (this.recognition) {
            try { this.recognition.stop(); } catch (e) {}
        }
    }

    speakText(text) {
        if (!this.voiceEnabled || !window.speechSynthesis) return;
        window.speechSynthesis.cancel();
        // Strip markdown and html for clean pronunciation
        const cleanText = text.replace(/<[^>]*>/g, '').replace(/[*#_~]/g, '');
        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.rate = 1.05;
        utterance.pitch = 1.0;
        window.speechSynthesis.speak(utterance);
    }

    toggleChat(forceState) {
        this.isOpen = (forceState !== undefined) ? forceState : !this.isOpen;
        if (this.isOpen) {
            this.window.classList.add('active');
            setTimeout(() => this.input && this.input.focus(), 150);
        } else {
            this.window.classList.remove('active');
            this.stopSpeechRecognition();
            if (window.speechSynthesis) window.speechSynthesis.cancel();
        }
    }

    appendMessage(text, sender = 'bot', hotels = [], compareUrl = null) {
        const msgDiv = document.createElement('div');
        msgDiv.className = `message ${sender}-message`;

        let formattedText = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        formattedText = formattedText.replace(/\[(.*?)\]\((.*?)\)/g, '<a href="$2" target="_blank" style="color:inherit;text-decoration:underline;">$1</a>');
        formattedText = formattedText.replace(/\n/g, '<br>');
        msgDiv.innerHTML = formattedText;

        // Hotel recommendation cards
        if (hotels && hotels.length > 0) {
            const cardsContainer = document.createElement('div');
            cardsContainer.className = 'd-flex flex-column gap-2 mt-2';

            hotels.forEach(h => {
                const imgUrl = (h.image && (h.image.url || h.image)) || 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=500';
                const price = (h.price || 0).toLocaleString('en-IN');
                const rating = (h.rating && h.rating > 0) ? h.rating.toFixed(1) : '4.8';
                const stayId = h._id || '';
                const location = h.location || 'India';
                const propType = h.propertyType || 'Stay';

                const card = document.createElement('div');
                card.className = 'chat-hotel-card';
                card.innerHTML = `
                    <img src="${imgUrl}" class="chat-hotel-img" alt="${h.title || 'Hotel'}">
                    <div class="chat-hotel-body">
                        <div class="d-flex justify-content-between align-items-center mb-1">
                            <span class="chat-hotel-badge"><i class="fa-solid fa-location-dot text-danger me-1"></i>${location}</span>
                            <span class="chat-hotel-badge fw-bold">${propType}</span>
                        </div>
                        <div class="chat-hotel-title" title="${h.title || ''}">${h.title || 'Hotel'}</div>
                        <div class="d-flex justify-content-between align-items-center mt-1">
                            <span class="chat-hotel-price">₹${price}<small class="text-muted fw-normal" style="font-size:0.75rem;">/night</small></span>
                            <span class="badge bg-dark small" style="font-size: 0.72rem;"><i class="fa-solid fa-star text-warning me-1"></i>${rating}</span>
                        </div>
                        <div class="d-flex gap-1 mt-2">
                            ${stayId ? `<a href="/listings/${stayId}/reserve" class="btn btn-danger btn-sm rounded-pill w-100 py-1 fw-semibold" style="font-size: 0.76rem;"><i class="fa-solid fa-bolt me-1"></i>Reserve</a>` : ''}
                            ${stayId ? `<a href="/listings/${stayId}" class="btn btn-outline-dark btn-sm rounded-pill w-100 py-1" style="font-size: 0.76rem;">View</a>` : ''}
                        </div>
                    </div>
                `;
                cardsContainer.appendChild(card);
            });
            msgDiv.appendChild(cardsContainer);
        }

        if (compareUrl) {
            const compareBtn = document.createElement('a');
            compareBtn.href = compareUrl;
            compareBtn.className = 'btn btn-outline-danger btn-sm rounded-pill w-100 mt-2 py-1 fw-bold text-center d-block shadow-sm';
            compareBtn.style.fontSize = '0.8rem';
            compareBtn.innerHTML = '<i class="fa-solid fa-scale-balanced me-1"></i> Open Regional Comparison Matrix &rarr;';
            msgDiv.appendChild(compareBtn);
        }

        this.messagesContainer.appendChild(msgDiv);
        this.scrollToBottom();

        // Speak aloud if sender is bot and voice is enabled
        if (sender === 'bot') {
            this.speakText(text);
        }
    }

    showTyping() {
        const indicator = document.createElement('div');
        indicator.className = 'typing-indicator';
        indicator.id = 'chatTyping';
        indicator.innerHTML = '<span></span><span></span><span></span>';
        this.messagesContainer.appendChild(indicator);
        this.scrollToBottom();
    }

    hideTyping() {
        const indicator = document.getElementById('chatTyping');
        if (indicator) indicator.remove();
    }

    updateOptions(options = []) {
        if (!this.optionsContainer) return;
        this.optionsContainer.innerHTML = '';
        if (!options || options.length === 0) {
            options = ["Hotels in Goa", "Hotels in Manali", "Compare Stays", "Hostels under ₹1000"];
        }
        options.forEach(opt => {
            const btn = document.createElement('button');
            btn.className = 'chat-option-button';
            btn.setAttribute('data-query', opt);
            btn.textContent = opt;
            this.optionsContainer.appendChild(btn);
        });
    }

    scrollToBottom() {
        if (this.messagesContainer) {
            this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
        }
    }

    // Instant local intelligence fallback
    getLocalFallbackResponse(query) {
        const lower = query.toLowerCase();
        if (lower.includes("goa")) {
            return {
                reply: "Top verified stays in **Goa** include beach villas in Anjuna and backpacker hostels starting from ₹650/night! All stays feature high-speed Wi-Fi and pool access.",
                compareUrl: "/compare?location=Goa",
                options: ["Hostels in Goa", "Compare Goa Stays", "Beachfront Villas", "Payment Info"]
            };
        } else if (lower.includes("jaipur")) {
            return {
                reply: "In **Jaipur**, you can experience royal heritage havelis near the City Palace, or friendly backpacker hostels near M.I. Road!",
                compareUrl: "/compare?location=Jaipur",
                options: ["Compare Jaipur Havelis", "Rambagh Palace", "Hostels in Jaipur", "How to Book"]
            };
        } else if (lower.includes("manali")) {
            return {
                reply: "In **Manali**, choose from cozy apple orchard hostels in Old Manali, river-view wooden chalets, and snow-view mountain cabins!",
                compareUrl: "/compare?location=Manali",
                options: ["Manali Cabins", "Zostel Manali", "Compare Manali Stays", "How to Book"]
            };
        } else if (lower.includes("udaipur")) {
            return {
                reply: "The City of Lakes **Udaipur** features breathtaking lake-facing heritage hotels and budget rooftop cafes overlooking Lake Pichola!",
                compareUrl: "/compare?location=Udaipur",
                options: ["Compare Udaipur Stays", "Lake Pichola Stays", "Hostels in Udaipur", "Payment Info"]
            };
        } else if (lower.includes("promo") || lower.includes("coupon") || lower.includes("discount") || lower.includes("code") || lower.includes("offer")) {
            return {
                reply: "🎁 **Active WanderLust Promo Codes for You:**\n• **WANDER20** &rarr; 20% Instant OFF on luxury resorts & villas\n• **FIRSTSTAY** &rarr; Flat ₹500 OFF on your first booking\n• **IND2026** &rarr; Flat ₹1,000 OFF on stays above ₹4,000\n\nEnter any code in the promo box on checkout to get your discount!",
                compareUrl: null,
                options: ["Hotels in Goa", "Hotels in Manali", "Compare Stays", "How to Book"]
            };
        } else if (lower.includes("plan") || lower.includes("itinerary") || lower.includes("schedule") || lower.includes("trip")) {
            return {
                reply: "🌴 **Personalized Travel Itinerary Assistant:**\nI can craft customized day-by-day sightseeing and culinary plans with recommended stays for **Goa, Jaipur, Manali, Udaipur & Kerala**! Which destination would you like me to curate?",
                compareUrl: "/compare?location=Goa",
                options: ["Plan 3-day Goa trip", "Plan 3-day Jaipur trip", "Plan Manali trip", "Compare Stays"]
            };
        } else if (lower.includes("compare") || lower.includes("chart") || lower.includes("best") || lower.includes("kaunsa")) {
            return {
                reply: "Our **Regional Comparison Matrix** lets you compare prices, ratings, pool/wifi amenities, capacity, and cancellation policies side-by-side to make the best pick!",
                compareUrl: "/compare?location=Goa",
                options: ["Compare Goa Stays", "Compare Jaipur Stays", "Compare Manali Stays", "Compare Udaipur Stays"]
            };
        } else if (lower.includes("pay") || lower.includes("book") || lower.includes("reserve") || lower.includes("razorpay")) {
            return {
                reply: "💳 **Booking is Instant & 100% Secure via Razorpay!**\n1. Select your stay and click 'Reserve'\n2. Choose your check-in & check-out dates\n3. Pay seamlessly via Cards, UPI (GPay/PhonePe), or NetBanking\n4. Get instant booking confirmation in **My Trips**!",
                compareUrl: null,
                options: ["Explore Stays", "View My Bookings", "Goa Hostels"]
            };
        } else if (lower.includes("cancel") || lower.includes("refund")) {
            return {
                reply: "🛡️ You can cancel active reservations anytime from your **My Trips** page with 1-click! Refund is automatically initiated according to the property's cancellation policy.",
                compareUrl: null,
                options: ["My Trips", "Flexible Stays in Goa", "Explore Hotels"]
            };
        } else {
            return {
                reply: "I'm here to help you discover authentic stays across **Goa, Jaipur, Manali, Udaipur, Mumbai & Kerala**, compare regional options side-by-side, or assist with booking. What would you like to explore?",
                compareUrl: "/compare?location=Goa",
                options: ["Hotels in Goa", "Hotels in Manali", "Compare Stays", "Hostels under ₹1000"]
            };
        }
    }

    async handleUserSubmit() {
        const query = this.input.value.trim();
        if (!query) return;

        this.input.value = '';
        this.appendMessage(query, 'user');
        this.showTyping();

        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 3500);

            const res = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: query }),
                signal: controller.signal
            });
            clearTimeout(timeoutId);

            if (!res.ok) throw new Error("HTTP error " + res.status);

            const data = await res.json();
            this.hideTyping();

            if (data.reply) {
                this.appendMessage(data.reply, 'bot', data.hotels || [], data.compareUrl || null);
            } else {
                const fb = this.getLocalFallbackResponse(query);
                this.appendMessage(fb.reply, 'bot', [], fb.compareUrl);
            }

            if (data.options && data.options.length > 0) {
                this.updateOptions(data.options);
            }
        } catch (err) {
            this.hideTyping();
            const fb = this.getLocalFallbackResponse(query);
            this.appendMessage(fb.reply, 'bot', [], fb.compareUrl);
            if (fb.options) this.updateOptions(fb.options);
        }
    }
}

// Immediate & bulletproof initialization
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        window.wanderlustChatbot = new WanderlustChatbot();
    });
} else {
    window.wanderlustChatbot = new WanderlustChatbot();
}
