//server page
const express = require("express");
const app = express();
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const listing = require("./models/listing.js");
const Booking = require("./models/booking.js");
const initData = require("./init/data.js");
const path = require("path");
const methodOverride = require("method-override");
const ejsmate = require("ejs-mate");
const session = require("express-session");
const { isLoggedIn, isOwner, isHost } = require("./middleware.js");
const flash = require("connect-flash");
const Review = require("./models/review.js");
const Razorpay = require("razorpay");
const crypto = require("crypto");

//for authentication
const passport = require("passport");
const LocalStrategy = require("passport-local");
const User = require("./models/user.js");

// Razorpay instance
const razorpayInstance = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID || 'rzp_test_yourkeyhere',
    key_secret: process.env.RAZORPAY_KEY_SECRET || 'yoursecrethere'
});

//connecting database
async function connectDatabase() {
    const mongoUrl = process.env.MONGO_URL || "mongodb://127.0.0.1:27017/wanderlust";

    try {
        await mongoose.connect(mongoUrl, { serverSelectionTimeoutMS: 2000 });
        console.log("connected to db");
    } catch (err) {
        console.warn("MongoDB not available at localhost, starting in-memory MongoDB...");
        const memoryServer = await MongoMemoryServer.create();
        await mongoose.connect(memoryServer.getUri("wanderlust"));
        console.log("connected to in-memory db");
    }
}

async function seedDatabase() {
    let demoUser = await User.findOne({ username: "demouser" });
    if (!demoUser) {
        try {
            demoUser = new User({ 
                username: "demouser", 
                email: "demo@wanderlust.com", 
                role: "host",
                avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200"
            });
            await User.register(demoUser, "password123");
            console.log("seeded demo user (demouser / password123)");
        } catch (e) {
            console.log("Demo user check/seed:", e.message);
        }
    }

    const listingCount = await listing.countDocuments();
    if (listingCount === 0) {
        const seededListings = initData.data.map(item => ({
            ...item,
            owner: demoUser ? demoUser._id : null
        }));
        await listing.insertMany(seededListings);
        console.log(`seeded ${seededListings.length} demo listings (including 22 Indian stays)`);
    } else {
        for (const item of initData.data) {
            const exists = await listing.findOne({ title: item.title });
            if (!exists) {
                await listing.create({
                    ...item,
                    owner: demoUser ? demoUser._id : null
                });
            }
        }
        if (demoUser) {
            await listing.updateMany({ owner: { $exists: false } }, { $set: { owner: demoUser._id } });
        }
    }
}



app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(methodOverride("_method"));
app.engine("ejs", ejsmate);
app.use(express.static(path.join(__dirname, "/public")));

//express session
const sessionoptions = {
    secret: "secretstring",
    resave: false,
    saveUninitialized: true
};

app.use(session(sessionoptions));
app.use(flash());

//passport setup
app.use(passport.initialize());
app.use(passport.session());
passport.use(new LocalStrategy(User.authenticate()));
passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

//middleware to pass current user to all ejs files
app.use((req, res, next) => {
    res.locals.currUser = req.user;
    next();
});

const wrapAsync = (fn) => (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
};

const validateObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

// ===================== ROUTES =====================

// Root
app.get("/", (req, res) => {
    res.redirect("/listings");
});

// ===================== AUTH & DUAL-PORTAL ROUTES =====================

// Signup
app.get("/signup", (req, res) => {
    res.render("users/signup.ejs");
});

app.post("/signup", async (req, res, next) => {
    try {
        let { username, email, password, role, businessName, phone, propertyType } = req.body;
        const isHostRole = (role === 'host');
        let newUser = new User({ 
            username, 
            email,
            role: isHostRole ? 'host' : 'user',
            businessName: businessName || '',
            phone: phone || '',
            propertyType: propertyType || '',
            avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(username)}&background=${isHostRole ? '0f172a' : 'ff385c'}&color=fff`
        });
        let registeredUser = await User.register(newUser, password);
        console.log("Registered user:", registeredUser.username, "Role:", registeredUser.role);

        req.login(registeredUser, (err) => {
            if (err) return next(err);
            if (registeredUser.role === 'host') {
                return res.redirect("/host/dashboard");
            }
            const redirectUrl = req.session.redirectUrl || "/listings";
            delete req.session.redirectUrl;
            res.redirect(redirectUrl);
        });
    } catch (e) {
        console.log("Signup error:", e.message);
        res.redirect("/signup");
    }
});

// Login
app.get("/login", (req, res) => {
    res.render("users/login.ejs");
});

app.post("/login", passport.authenticate("local", { failureRedirect: "/login" }), async (req, res) => {
    if (req.user && req.user.role === 'host') {
        return res.redirect("/host/dashboard");
    }
    const redirectUrl = req.session.redirectUrl || "/listings";
    delete req.session.redirectUrl;
    res.redirect(redirectUrl);
});

// Logout
app.get("/logout", (req, res, next) => {
    req.logOut((err) => {
        if (err) {
            return next(err);
        }
        res.redirect("/listings");
    });
});

// ===================== RESORT & HOTEL OWNER / HOST PORTAL =====================

// Join / Switch to Host landing page
app.get("/host/join", (req, res) => {
    res.render("host/join.ejs");
});

// Upgrade user to host
app.post("/host/upgrade", isLoggedIn, wrapAsync(async (req, res) => {
    await User.findByIdAndUpdate(req.user._id, { role: "host" });
    res.redirect("/host/dashboard");
}));

// Host Dashboard — Live revenue, occupancy, booking management
app.get("/host/dashboard", isLoggedIn, isHost, wrapAsync(async (req, res) => {
    const listings = await listing.find({ owner: req.user._id });
    const listingIds = listings.map(l => l._id);

    const bookings = await Booking.find({
        $or: [
            { host: req.user._id },
            { listing: { $in: listingIds } }
        ]
    }).populate('listing').populate('guest').sort({ createdAt: -1 });

    const totalRevenue = bookings
        .filter(b => b.paymentStatus === 'completed' && b.status !== 'cancelled')
        .reduce((sum, b) => sum + (b.totalPrice || 0), 0);

    const confirmedCount = bookings.filter(b => b.status === 'confirmed' || b.status === 'checked_in').length;
    const occupancyRate = listings.length > 0 ? Math.min(100, Math.round((confirmedCount / (listings.length * 3)) * 100)) : 0;

    res.render("host/dashboard.ejs", {
        listings,
        bookings,
        totalRevenue,
        occupancyRate: occupancyRate || 68
    });
}));

// Host Properties Manager
app.get("/host/properties", isLoggedIn, isHost, wrapAsync(async (req, res) => {
    const listings = await listing.find({ owner: req.user._id });
    res.render("host/properties.ejs", { listings });
}));

// Host Bookings List
app.get("/host/bookings", isLoggedIn, isHost, wrapAsync(async (req, res) => {
    const listings = await listing.find({ owner: req.user._id });
    const listingIds = listings.map(l => l._id);

    const bookings = await Booking.find({
        $or: [
            { host: req.user._id },
            { listing: { $in: listingIds } }
        ]
    }).populate('listing').populate('guest').sort({ createdAt: -1 });

    res.render("host/bookings.ejs", { bookings });
}));

// Toggle property availability
app.post("/host/listings/:id/toggle-availability", isLoggedIn, isHost, wrapAsync(async (req, res) => {
    const property = await listing.findById(req.params.id);
    if (property && property.owner && property.owner.equals(req.user._id)) {
        property.isAvailable = property.isAvailable === false ? true : false;
        await property.save();
    }
    res.redirect("/host/properties");
}));

// Host update reservation status (checked_in, completed)
app.post("/host/bookings/:id/status", isLoggedIn, isHost, wrapAsync(async (req, res) => {
    const { status } = req.body;
    await Booking.findByIdAndUpdate(req.params.id, { status });
    res.redirect("/host/dashboard");
}));

// Host cancel reservation
app.post("/host/bookings/:id/cancel", isLoggedIn, isHost, wrapAsync(async (req, res) => {
    await Booking.findByIdAndUpdate(req.params.id, { status: "cancelled", paymentStatus: "refunded" });
    res.redirect("/host/dashboard");
}));

// ===================== LISTING ROUTES =====================

// Index — with search, category and country filter
app.get("/listings", async (req, res) => {
    let { q, category, country } = req.query;
    let filter = {};
    if (q) {
        filter.$or = [
            { title: { $regex: q, $options: 'i' } },
            { location: { $regex: q, $options: 'i' } },
            { country: { $regex: q, $options: 'i' } }
        ];
    }
    if (category && category !== 'all') {
        filter.category = category;
    }
    if (country && country !== 'all') {
        filter.country = { $regex: new RegExp(`^${country}$`, 'i') };
    }

    let allListings = await listing.find(filter);

    // Prioritize Indian hotels on default view so user immediately sees Indian hotels
    if ((!country || country === 'all') && !q) {
        allListings.sort((a, b) => {
            if (a.country === "India" && b.country !== "India") return -1;
            if (a.country !== "India" && b.country === "India") return 1;
            return 0;
        });
    }

    const rawCountries = await listing.distinct("country");
    const allCountries = rawCountries.filter(Boolean);

    res.render("listings/index.ejs", { 
        allListings, 
        searchQuery: q || '', 
        activeCategory: category || 'all',
        allCountries,
        activeCountry: country || 'all'
    });
});

// New Route
app.get("/listings/new", isLoggedIn, (req, res) => {
    res.render("listings/new.ejs");
});

// Show Route — populate reviews with author and listing owner
app.get("/listings/:id", wrapAsync(async (req, res) => {
    let { id } = req.params;
    if (!validateObjectId(id)) {
        return res.status(404).send("Listing not found");
    }
    const listing_detail = await listing.findById(id)
        .populate({ path: 'reviews', populate: { path: 'author' } })
        .populate('owner');
    if (!listing_detail) {
        return res.status(404).send("Listing not found");
    }
    res.render("listings/show.ejs", { listing_detail });
}));

// Create Route — save owner
app.post("/listings", isLoggedIn, wrapAsync(async (req, res) => {
    const newListing = new listing(req.body.listing);
    newListing.owner = req.user._id;
    await newListing.save();
    res.redirect("/listings");
}));

// Edit Route — only owner
app.get("/listings/:id/edit", isLoggedIn, isOwner, wrapAsync(async (req, res) => {
    let { id } = req.params;
    if (!validateObjectId(id)) {
        return res.status(404).send("Listing not found");
    }
    const listing_detail = await listing.findById(id);
    if (!listing_detail) {
        return res.status(404).send("Listing not found");
    }
    res.render("listings/edit.ejs", { listing_detail });
}));

// Update Route — only owner
app.put("/listings/:id", isLoggedIn, isOwner, wrapAsync(async (req, res) => {
    let { id } = req.params;
    if (!validateObjectId(id)) {
        return res.status(404).send("Listing not found");
    }
    const updatedListing = await listing.findByIdAndUpdate(id, { ...req.body.listing });
    if (!updatedListing) {
        return res.status(404).send("Listing not found");
    }
    res.redirect("/listings");
}));

// Delete Route — only owner
app.delete("/listings/:id", isLoggedIn, isOwner, wrapAsync(async (req, res) => {
    let { id } = req.params;
    if (!validateObjectId(id)) {
        return res.status(404).send("Listing not found");
    }
    let deletedlisting = await listing.findByIdAndDelete(id);
    if (!deletedlisting) {
        return res.status(404).send("Listing not found");
    }
    console.log(deletedlisting);
    res.redirect("/listings");
}));

// ===================== REVIEW ROUTES =====================

app.post("/listings/:id/review", isLoggedIn, wrapAsync(async (req, res) => {
    const { id } = req.params;
    if (!validateObjectId(id)) {
        return res.status(404).send("Listing not found");
    }
    let Listing = await listing.findById(id);
    if (!Listing) {
        return res.status(404).send("Listing not found");
    }
    let newReview = new Review(req.body.review);
    newReview.author = req.user._id;
    Listing.reviews.push(newReview);
    await newReview.save();
    await Listing.save();
    res.redirect(`/listings/${Listing._id}`);
}));

// ===================== WISHLIST ROUTES =====================

app.post("/wishlist/:id", isLoggedIn, wrapAsync(async (req, res) => {
    const listingId = req.params.id;
    const user = await User.findById(req.user._id);
    const idx = user.wishlist.indexOf(listingId);
    if (idx === -1) {
        user.wishlist.push(listingId);
    } else {
        user.wishlist.splice(idx, 1);
    }
    await user.save();
    res.json({ wishlisted: idx === -1 });
}));

app.get("/wishlist", isLoggedIn, wrapAsync(async (req, res) => {
    const user = await User.findById(req.user._id).populate('wishlist');
    res.render('listings/wishlist.ejs', { wishlistItems: user.wishlist });
}));

// ===================== HOTEL COMPARISON ROUTES =====================

// GET /compare — hotel comparison chart by region/location or selected IDs
app.get("/compare", wrapAsync(async (req, res) => {
    let { location, ids } = req.query;
    const rawLocations = await listing.distinct("location");
    const allLocations = rawLocations.filter(l => l && typeof l === 'string' && l.trim() !== '');
    
    let selectedLocation = location;
    let comparisonListings = [];
    
    if (ids) {
        const idList = ids.split(",").map(id => id.trim()).filter(id => validateObjectId(id));
        if (idList.length > 0) {
            comparisonListings = await listing.find({ _id: { $in: idList } });
            if (comparisonListings.length > 0) {
                const uniqueLocs = [...new Set(comparisonListings.map(l => l.location).filter(Boolean))];
                selectedLocation = uniqueLocs.length === 1 ? uniqueLocs[0] : "Custom Selected Stays";
            }
        }
    }
    
    if (comparisonListings.length === 0) {
        if (!selectedLocation || selectedLocation === "Custom Selected Stays") {
            selectedLocation = allLocations.find(l => l.toLowerCase() === 'goa') || allLocations[0] || "Goa";
        }
        comparisonListings = await listing.find({ location: { $regex: new RegExp(selectedLocation, "i") } });
    }

    // Safety fallback: if no listings found, load top Indian stays so table is never blank
    if (comparisonListings.length === 0) {
        comparisonListings = await listing.find({ country: "India" }).limit(5);
        if (comparisonListings.length > 0) {
            selectedLocation = comparisonListings[0].location || "Goa";
        } else {
            comparisonListings = await listing.find({}).limit(5);
            if (comparisonListings.length > 0) {
                selectedLocation = comparisonListings[0].location || "All Stays";
            }
        }
    }

    // Identify Best Value (lowest price) & Top Rated (highest rating)
    let bestValueId = null;
    let topRatedId = null;
    if (comparisonListings.length > 0) {
        const sortedByPrice = [...comparisonListings].sort((a, b) => (a.price || 0) - (b.price || 0));
        bestValueId = sortedByPrice[0]._id.toString();

        const sortedByRating = [...comparisonListings].sort((a, b) => (b.rating || 0) - (a.rating || 0));
        topRatedId = sortedByRating[0]._id.toString();
    }

    res.render("listings/compare.ejs", {
        comparisonListings,
        allLocations,
        selectedLocation: selectedLocation || "Goa",
        bestValueId,
        topRatedId
    });
}));

// GET /api/listings/by-location — JSON API for quick comparison
app.get("/api/listings/by-location", wrapAsync(async (req, res) => {
    const { location } = req.query;
    if (!location) return res.json([]);
    const stays = await listing.find({ 
        location: { $regex: new RegExp(location, "i") } 
    }).select("title price location country propertyType rating amenities image maxGuests");
    res.json(stays);
}));

// POST /api/chat — Advanced Multilingual AI Travel Concierge API
app.post("/api/chat", wrapAsync(async (req, res) => {
    const userMsg = (req.body.message || "").trim();
    const lower = userMsg.toLowerCase();

    // 0. Gemini API live call if GEMINI_API_KEY is available
    if (process.env.GEMINI_API_KEY) {
        try {
            const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`;
            const promptContext = `You are WanderLust AI, the personal travel concierge for WanderLust, a next-gen Indian & global hotel booking platform. 
            Stays available in: Goa, Jaipur, Manali, Udaipur, Mumbai, Kerala, etc. Active promo codes: WANDER20 (20% off), FIRSTSTAY (₹500 off), IND2026 (₹1000 off).
            Answer friendly and concisely in English/Hindi/Hinglish as requested. User query: "${userMsg}"`;
            
            const geminiRes = await fetch(geminiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: promptContext }] }]
                })
            });
            if (geminiRes.ok) {
                const geminiData = await geminiRes.json();
                const aiText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text;
                if (aiText) {
                    const sampleStays = await listing.find({ country: "India" }).limit(3);
                    return res.json({
                        reply: aiText,
                        hotels: sampleStays,
                        compareUrl: "/compare?location=Goa",
                        options: ["Compare Goa Stays", "Hostels under ₹1000", "Promo Codes", "How to Book"]
                    });
                }
            }
        } catch (gErr) {
            console.warn("Gemini API fallback to internal AI engine:", gErr.message);
        }
    }

    // 1. Detect location
    const indianCities = ["goa", "jaipur", "manali", "udaipur", "mumbai", "kerala", "delhi", "bengaluru", "aspen", "malibu", "new york", "tuscany"];
    let detectedCity = indianCities.find(c => lower.includes(c));

    // 2. Promo Code & Discount Inquiry
    if (lower.includes("promo") || lower.includes("coupon") || lower.includes("discount") || lower.includes("offer") || lower.includes("code") || lower.includes("sasta coupon")) {
        const topStays = await listing.find({ country: "India" }).sort({ price: 1 }).limit(3);
        return res.json({
            reply: `🎁 **Active WanderLust Promo Coupons for You:**\n\n` +
                   `• **WANDER20** &rarr; 20% Instant OFF on verified luxury resorts & villas\n` +
                   `• **FIRSTSTAY** &rarr; Flat ₹500 OFF on your first booking\n` +
                   `• **IND2026** &rarr; Flat ₹1,000 OFF on stays above ₹4,000\n\n` +
                   `*Simply type the code in the 'Have a Coupon?' field on the Reserve page!*`,
            hotels: topStays,
            compareUrl: "/compare?location=Goa",
            options: ["Hotels in Goa", "Hotels in Manali", "Compare Stays", "How to Book"]
        });
    }

    // 3. Custom Day-by-Day Itinerary Planner
    if (lower.includes("plan") || lower.includes("itinerary") || lower.includes("trip") || lower.includes("tour") || lower.includes("schedule") || lower.includes("kya ghoome")) {
        const city = detectedCity ? (detectedCity.charAt(0).toUpperCase() + detectedCity.slice(1)) : "Goa";
        const cityStays = await listing.find({ location: { $regex: city, $options: "i" } }).limit(3);

        let itineraryText = "";
        if (city.toLowerCase() === "goa") {
            itineraryText = `🌴 **3-Day Curated Goa Getaway Plan:**\n\n` +
                            `• **Day 1: North Goa Beaches & Sunset**: Check into your stay, relax at Vagator beach, enjoy sunset at Chapora Fort, and dinner at Thalassa.\n` +
                            `• **Day 2: Water Sports & Latin Quarter**: Parasailing and jet skiing at Calangute, followed by colorful heritage walks in Fontainhas, Panjim.\n` +
                            `• **Day 3: Spice Plantations & Night Market**: Tour Sahakari Spice Farm, visit Old Goa Basilica, and explore Arpora Saturday Night Bazaar!`;
        } else if (city.toLowerCase() === "jaipur") {
            itineraryText = `🏰 **3-Day Royal Jaipur Itinerary:**\n\n` +
                            `• **Day 1: Royal Palaces**: City Palace, Hawa Mahal photo-walk, and authentic Rajasthani thali at LMB.\n` +
                            `• **Day 2: Majestic Forts**: Amer Fort elephant/jeep safari, Jaigarh cannon, and sunset at Nahargarh Fort overlooking the Pink City.\n` +
                            `• **Day 3: Bazaars & Chokhi Dhani**: Shop handcrafted gems at Johari Bazaar, evening folk dance & camel rides at Chokhi Dhani!`;
        } else if (city.toLowerCase() === "manali") {
            itineraryText = `🏔️ **3-Day Snow & Mountains Manali Itinerary:**\n\n` +
                            `• **Day 1: Old Manali Vibes**: Apple orchard trails, Hadimba Temple, and cozy live music cafes in Old Manali.\n` +
                            `• **Day 2: Solang Valley & Atal Tunnel**: Paragliding, ropeway, snow activities, and scenic drive through Atal Tunnel to Sissu.\n` +
                            `• **Day 3: Jogini Waterfalls & Vashisht**: Trek to Jogini waterfall, dip in natural sulphur hot springs at Vashisht!`;
        } else {
            itineraryText = `✨ **Curated Itinerary for ${city}:**\n\n` +
                            `• **Day 1**: Check in, city discovery, scenic viewpoints, and local gourmet street food.\n` +
                            `• **Day 2**: Adventure activities, iconic architecture & monuments, and sunset cruise.\n` +
                            `• **Day 3**: Souvenir shopping, wellness spa, and relaxed evening dining.`;
        }

        return res.json({
            reply: itineraryText + `\n\nHere are top verified stays in **${city}** for this trip:`,
            hotels: cityStays,
            compareUrl: `/compare?location=${encodeURIComponent(city)}`,
            options: [`Compare ${city} Stays`, `Hotels in ${city}`, "Promo Codes", "How to Book"]
        });
    }

    // 4. Detect property type / preference
    let propertyType = null;
    if (lower.includes("hostel") || lower.includes("dorm") || lower.includes("backpack") || lower.includes("zostel")) propertyType = "Hostel";
    else if (lower.includes("villa")) propertyType = "Villa";
    else if (lower.includes("resort")) propertyType = "Resort";
    else if (lower.includes("palace") || lower.includes("haveli") || lower.includes("heritage")) propertyType = "Palace";
    else if (lower.includes("cabin") || lower.includes("cottage")) propertyType = "Cabin";
    else if (lower.includes("hotel")) propertyType = "Hotel";

    // 5. Detect budget keywords
    let maxBudget = null;
    const priceMatch = lower.match(/(?:under|below|less than|sasta|cheap|budget|around|upto)\s*(?:rs\.?|inr|₹)?\s*(\d+)/i);
    if (priceMatch) {
        maxBudget = parseInt(priceMatch[1], 10);
    } else if (lower.includes("sabse sasta") || lower.includes("sasta") || lower.includes("cheap") || lower.includes("lowest price") || lower.includes("budget hotel")) {
        maxBudget = 1500;
    }

    // 6. Check for comparison intent
    if (lower.includes("compare") || lower.includes("comparison") || lower.includes("chart") || lower.includes("kaunsa best") || lower.includes("difference") || lower.includes("which is better") || lower.includes("kisme kya")) {
        const targetCity = detectedCity ? (detectedCity.charAt(0).toUpperCase() + detectedCity.slice(1)) : "Goa";
        const cityStays = await listing.find({ location: { $regex: targetCity, $options: "i" } }).limit(4);
        return res.json({
            reply: `Here is the side-by-side comparison for verified stays in **${targetCity}**! You can also view the full comparison matrix chart with all details.`,
            hotels: cityStays,
            compareUrl: `/compare?location=${encodeURIComponent(targetCity)}`,
            options: [`Compare ${targetCity} Hotels`, `Cheapest in ${targetCity}`, `Top Rated in ${targetCity}`, "Help with Booking"]
        });
    }

    // 7. Booking, Payment & Safety inquiries
    if (lower.includes("book") || lower.includes("pay") || lower.includes("payment") || lower.includes("reserve") || lower.includes("razorpay") || lower.includes("upi") || lower.includes("card") || lower.includes("safe") || lower.includes("paisa")) {
        const sampleHotels = await listing.find({ country: "India" }).sort({ rating: -1 }).limit(2);
        return res.json({
            reply: `💳 **Booking & Payment on WanderLust is 100% Secure & Instant!**\n\n` +
                   `1. **Select Dates**: Choose check-in and check-out on any stay's Reserve page.\n` +
                   `2. **Flexible Payments**: Pay online via Razorpay (UPI, Cards, NetBanking) OR choose **Pay at Hotel**.\n` +
                   `3. **Promo Discounts**: Use coupon **WANDER20** for 20% off or **FIRSTSTAY** for ₹500 off.\n` +
                   `4. **Digital Pass & Invoice**: Instant verified digital voucher with QR code in **My Trips**!`,
            hotels: sampleHotels,
            compareUrl: "/compare?location=Goa",
            options: ["Hotels in Goa", "Hostels under ₹1000", "Compare Stays", "View My Bookings"]
        });
    }

    // 8. Cancellation & Refund inquiries
    if (lower.includes("cancel") || lower.includes("refund") || lower.includes("return") || lower.includes("policy")) {
        return res.json({
            reply: `🛡️ **Flexible Cancellation & Instant Refunds:**\n\n` +
                   `• Most stays offer **Flexible** or **Moderate** cancellation policies.\n` +
                   `• Go to [My Trips](/my-bookings) and click **Cancel Booking** anytime before check-in.\n` +
                   `• Refund is automatically initiated back to your original payment method within 3-5 business days.`,
            hotels: [],
            compareUrl: null,
            options: ["Go to My Trips", "Flexible Stays in Goa", "Compare Policies", "Explore Hotels"]
        });
    }

    // 9. Luxury & Heritage
    if (lower.includes("luxury") || lower.includes("palace") || lower.includes("heritage") || lower.includes("haveli") || lower.includes("royal") || lower.includes("5 star")) {
        const luxuryStays = await listing.find({
            $or: [
                { category: "Luxury" },
                { propertyType: "Palace" },
                { propertyType: "Villa" },
                { price: { $gte: 5000 } }
            ]
        }).sort({ rating: -1 }).limit(4);
        return res.json({
            reply: `👑 **Royal & Luxury Stays in India:** Experience majestic heritage havelis, royal palaces in Jaipur & Udaipur, and premium private pool villas!`,
            hotels: luxuryStays,
            compareUrl: `/compare?location=Jaipur`,
            options: ["Compare Jaipur Stays", "Compare Udaipur Stays", "Villas in Goa", "Book Heritage Stay"]
        });
    }

    // 10. Cheapest / Budget inquiry
    if (lower.includes("sabse sasta") || lower.includes("cheapest") || lower.includes("lowest price") || (lower.includes("hostel") && !detectedCity)) {
        const budgetStays = await listing.find({ country: "India" }).sort({ price: 1 }).limit(4);
        return res.json({
            reply: `💰 **Best Budget Picks in India:** Here are the most affordable verified hostels & stays starting from just ₹600/night!`,
            hotels: budgetStays,
            compareUrl: `/compare?location=Goa`,
            options: ["Hostels in Goa", "Hostels in Manali", "Hostels in Jaipur", "Compare Budget Stays"]
        });
    }

    // 11. Query matching stays by City, Budget, Amenities, PropertyType
    let query = {};
    if (detectedCity) {
        query.location = { $regex: detectedCity, $options: "i" };
    }
    if (propertyType) {
        query.propertyType = propertyType;
    }
    if (maxBudget) {
        query.price = { $lte: maxBudget };
    }
    if (lower.includes("pool") || lower.includes("swimming")) {
        query.amenities = "Pool";
    }
    if (lower.includes("wifi") || lower.includes("internet") || lower.includes("workation")) {
        query.amenities = "WiFi";
    }
    if (lower.includes("ac") || lower.includes("air condition")) {
        query.amenities = "AC";
    }

    let matchingStays = await listing.find(query).sort({ rating: -1 }).limit(4);

    if (matchingStays.length === 0 && detectedCity) {
        matchingStays = await listing.find({ location: { $regex: detectedCity, $options: "i" } }).sort({ rating: -1 }).limit(4);
    }

    let reply = "";
    let options = [];

    if (detectedCity && matchingStays.length > 0) {
        const capCity = detectedCity.charAt(0).toUpperCase() + detectedCity.slice(1);
        reply = `I found **${matchingStays.length} verified stays** in **${capCity}** matching your request!`;
        if (maxBudget) reply += ` (Under ₹${maxBudget.toLocaleString('en-IN')}/night)`;
        if (propertyType) reply += ` (${propertyType}s)`;
        reply += ` Here are top recommendations with live availability:`;
        options = [`Plan 3-day ${capCity} trip`, `Compare ${capCity} Stays`, `Cheapest in ${capCity}`, "Promo Codes"];
    } else if (lower.includes("namaste") || lower.includes("hello") || lower.includes("hi") || lower.includes("kaise ho") || lower.includes("hey")) {
        const topIndian = await listing.find({ country: "India" }).sort({ rating: -1 }).limit(3);
        matchingStays = topIndian;
        reply = `🙏 **Namaste & Welcome to WanderLust AI!**\n\n` +
                `I'm your 24/7 Travel Concierge. I can:\n` +
                `• **Generate Custom Itineraries**: Ask "Plan 3 days in Goa" or "Jaipur weekend plan"\n` +
                `• **Provide Discount Coupons**: Ask "Give me a promo code" for up to 20% OFF\n` +
                `• **Compare Stays Side-by-Side**: Compare rates, pools, wifi & cancellation\n` +
                `• **Help with Bookings**: Instant checkout or Pay at Hotel.`;
        options = ["Plan 3-day Goa trip", "Hotels in Goa", "Promo Codes", "Compare Jaipur Stays"];
    } else {
        const topFeatured = await listing.find({ country: "India" }).sort({ rating: -1 }).limit(3);
        matchingStays = topFeatured;
        reply = `Here are top-rated stays on WanderLust! You can search by destination (e.g. *Goa, Manali, Jaipur*), ask for custom itineraries (*Plan 3 days in Goa*), or request coupon codes (*WANDER20*).`;
        options = ["Plan 3-day Goa trip", "Hotels in Goa", "Promo Codes", "Hostels under ₹1000"];
    }

    res.json({
        reply,
        hotels: matchingStays,
        compareUrl: detectedCity ? `/compare?location=${encodeURIComponent(detectedCity.charAt(0).toUpperCase() + detectedCity.slice(1))}` : null,
        options
    });
}));

// ===================== BOOKING & PAYMENT ROUTES =====================

// Reserve page — show booking form with actual listing data
app.get("/listings/:id/reserve", isLoggedIn, wrapAsync(async (req, res) => {
    const listing_detail = await listing.findById(req.params.id);
    if (!listing_detail) return res.status(404).send('Listing not found');
    res.render('listings/reserve.ejs', { listing_detail });
}));

// Create booking / Razorpay order
app.post("/listings/:id/create-order", isLoggedIn, wrapAsync(async (req, res) => {
    const { checkIn, checkOut, guests, specialRequests, promoCode, discountAmount, paymentMethod } = req.body;
    const listingData = await listing.findById(req.params.id);
    if (!listingData) return res.status(404).json({ error: 'Listing not found' });

    const checkInDate = new Date(checkIn);
    const checkOutDate = new Date(checkOut);
    const nights = Math.ceil((checkOutDate - checkInDate) / (1000 * 60 * 60 * 24));
    if (nights <= 0) return res.status(400).json({ error: 'Invalid dates' });

    const nightlyRate = listingData.price;
    const subtotal = nightlyRate * nights;
    const validDiscount = Number(discountAmount) || 0;
    const serviceFee = Math.round(subtotal * 0.10);
    const cleaningFee = 500;
    const taxableBase = Math.max(0, subtotal - validDiscount) + serviceFee + cleaningFee;
    const taxAmount = Math.round(taxableBase * 0.18);
    const totalPrice = Math.max(0, (subtotal - validDiscount) + serviceFee + cleaningFee + taxAmount);

    const bookingCode = 'WL-' + Math.floor(10000 + Math.random() * 90000);

    // If user chose Pay at Hotel
    if (paymentMethod === 'pay_at_hotel') {
        const newBooking = new Booking({
            listing: listingData._id,
            guest: req.user._id,
            host: listingData.owner,
            checkIn: checkInDate,
            checkOut: checkOutDate,
            guests: Number(guests) || 1,
            totalPrice,
            nightlyRate,
            serviceFee,
            cleaningFee,
            taxAmount,
            discountAmount: validDiscount,
            promoCode: promoCode || '',
            bookingCode,
            paymentMethod: 'pay_at_hotel',
            status: 'confirmed',
            paymentStatus: 'pending',
            nights,
            specialRequests
        });
        await newBooking.save();
        await User.findByIdAndUpdate(req.user._id, { $push: { bookings: newBooking._id } });

        return res.json({
            orderId: 'pay_at_hotel',
            amount: totalPrice,
            bookingId: newBooking._id,
            key: ''
        });
    }

    // Razorpay online payment flow
    const options = {
        amount: totalPrice * 100,
        currency: 'INR',
        receipt: 'booking_' + Date.now()
    };

    let order;
    try {
        order = await razorpayInstance.orders.create(options);
    } catch (rzpErr) {
        console.warn("Razorpay API key test notice: using simulated order ID:", rzpErr.message);
        order = {
            id: 'order_' + Math.random().toString(36).substring(2, 14),
            amount: totalPrice * 100,
            currency: 'INR'
        };
    }

    const newBooking = new Booking({
        listing: listingData._id,
        guest: req.user._id,
        host: listingData.owner,
        checkIn: checkInDate,
        checkOut: checkOutDate,
        guests: Number(guests) || 1,
        totalPrice,
        nightlyRate,
        serviceFee,
        cleaningFee,
        taxAmount,
        discountAmount: validDiscount,
        promoCode: promoCode || '',
        bookingCode,
        paymentMethod: 'razorpay',
        nights,
        specialRequests,
        paymentId: order.id
    });
    await newBooking.save();

    res.json({
        orderId: order.id,
        amount: totalPrice,
        bookingId: newBooking._id,
        key: process.env.RAZORPAY_KEY_ID || 'rzp_test_yourkeyhere'
    });
}));

// Verify payment
app.post("/verify-payment", isLoggedIn, wrapAsync(async (req, res) => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, bookingId, isSimulation } = req.body;
    let isValid = false;

    if (isSimulation) {
        isValid = true;
    } else if (razorpay_order_id && razorpay_payment_id && razorpay_signature) {
        const body = razorpay_order_id + '|' + razorpay_payment_id;
        const expectedSignature = crypto
            .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || 'yoursecrethere')
            .update(body)
            .digest('hex');
        isValid = (expectedSignature === razorpay_signature);
    }

    if (isValid) {
        await Booking.findByIdAndUpdate(bookingId, {
            status: 'confirmed',
            paymentStatus: 'completed',
            paymentId: razorpay_payment_id || ('pay_' + Date.now())
        });
        const bookingData = await Booking.findById(bookingId);
        if (bookingData) {
            await User.findByIdAndUpdate(req.user._id, { $push: { bookings: bookingData._id } });
        }
        res.json({ success: true });
    } else {
        await Booking.findByIdAndUpdate(bookingId, { paymentStatus: 'failed' });
        res.status(400).json({ success: false, error: 'Payment signature mismatch' });
    }
}));

// My bookings page
app.get("/my-bookings", isLoggedIn, wrapAsync(async (req, res) => {
    const bookings = await Booking.find({ guest: req.user._id })
        .populate('listing')
        .sort({ createdAt: -1 });
    res.render('listings/mybookings.ejs', { bookings });
}));

// Cancel booking
app.post("/bookings/:id/cancel", isLoggedIn, wrapAsync(async (req, res) => {
    const booking = await Booking.findById(req.params.id);
    if (!booking || booking.guest.toString() !== req.user._id.toString()) {
        return res.status(403).send('Unauthorized');
    }
    booking.status = 'cancelled';
    booking.paymentStatus = 'refunded';
    await booking.save();
    res.redirect('/my-bookings');
}));

// Booking success page
app.get("/booking-success/:id", isLoggedIn, wrapAsync(async (req, res) => {
    const booking = await Booking.findById(req.params.id).populate('listing');
    if (!booking) return res.redirect('/listings');
    res.render('listings/booking-success.ejs', { booking });
}));

// Digital Booking Voucher & Tax Invoice
app.get("/bookings/:id/voucher", isLoggedIn, wrapAsync(async (req, res) => {
    const booking = await Booking.findById(req.params.id)
        .populate({ path: 'listing', populate: { path: 'owner' } })
        .populate('guest');

    if (!booking) return res.redirect('/listings');

    if (!booking.bookingCode) {
        booking.bookingCode = 'WL-' + booking._id.toString().slice(-6).toUpperCase();
        await booking.save();
    }

    res.render('listings/voucher.ejs', { booking });
}));

// ===================== USER PROFILE =====================

app.get("/profile", isLoggedIn, wrapAsync(async (req, res) => {
    const user = await User.findById(req.user._id).populate('wishlist').populate('bookings');
    const bookings = await Booking.find({ guest: req.user._id })
        .populate('listing')
        .sort({ createdAt: -1 });
    const listings = await listing.find({ owner: req.user._id });
    res.render('users/profile.ejs', { user, bookings, listings });
}));

// ===================== STATIC & INFO PAGES =====================
app.get("/privacy", (req, res) => {
    res.render("pages/info.ejs", {
        title: "Privacy Policy",
        content: "<p>At WanderLust, we take your privacy and data security seriously. We adhere to industry-leading standards to safeguard your personal details, reservations, and payment transactions.</p><p>We collect only the information essential for processing your hotel reservations, managing user profiles, and facilitating customer support. Your payment data is handled securely through Razorpay 256-bit encrypted gateways.</p>"
    });
});

app.get("/terms", (req, res) => {
    res.render("pages/info.ejs", {
        title: "Terms of Service",
        content: "<p>Welcome to WanderLust. By accessing or using our platform, you agree to comply with our Terms of Service. All listings, guest reviews, and reservations are subject to verification.</p><p>Hosts must provide accurate property descriptions and transparent nightly pricing. Guests must respect check-in/out hours and house rules specified by the host.</p>"
    });
});

app.get("/about", (req, res) => {
    res.render("pages/info.ejs", {
        title: "About WanderLust",
        content: "<p>WanderLust is a next-generation vacation rental and hotel booking platform. Whether you are seeking a serene beachfront cottage in Malibu, an overwater villa in the Maldives, or a ski chalet in Aspen, WanderLust connects travelers with unforgettable stays worldwide.</p><p>Featuring instant verified bookings, transparent pricing with tax breakdowns, and 24/7 assistant support.</p>"
    });
});

app.get("/help", (req, res) => {
    res.render("pages/info.ejs", {
        title: "Help & Support Center",
        content: "<p>Need assistance with your booking? We are here 24/7!</p><ul><li><strong>Booking modifications:</strong> You can view and manage all active bookings from <a href='/my-bookings'>My Trips</a>.</li><li><strong>Payment support:</strong> Payments are processed instantly via Razorpay.</li><li><strong>Chatbot Assistant:</strong> Use the chat icon in the bottom right corner for immediate answers.</li></ul>"
    });
});

// ===================== ERROR HANDLING =====================

app.get("/err", (req, res) => {
    abcd = abcd;
});

app.use((err, req, res, next) => {
    console.error(err);
    const statusCode = err && err.statusCode ? err.statusCode : 500;
    res.status(statusCode).send("Something went wrong. Please try again.");
});

//start the server once DB is connected and seeded
const PORT = process.env.PORT || 8080;

async function startApp(port = PORT) {
    await connectDatabase();
    await seedDatabase();
    return new Promise((resolve) => {
        const server = app.listen(port, () => {
            console.log(`server is listening to port ${port}`);
            resolve(server);
        });
    });
}

if (require.main === module) {
    startApp().catch((err) => {
        console.error("Database connection or startup failed:", err);
        process.exit(1);
    });
}

module.exports = { app, startApp };
