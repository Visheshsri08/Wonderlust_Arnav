const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const initdata = require("./data.js");
const listing = require("../models/listing.js");
const User = require("../models/user.js");

const MONGO_URL = process.env.MONGO_URL || "mongodb://127.0.0.1:27017/wanderlust";

async function main() {
    try {
        await mongoose.connect(MONGO_URL, { serverSelectionTimeoutMS: 2000 });
        console.log("connected to db");
    } catch (err) {
        console.log("local db failed, starting in-memory db...");
        const memoryServer = await MongoMemoryServer.create();
        await mongoose.connect(memoryServer.getUri("wanderlust"));
        console.log("connected to in-memory db");
    }
}

const initDB = async () => {
    await main();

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
        } catch (e) {
            console.log("Demo user notice:", e.message);
        }
    }

    await listing.deleteMany({});
    const listingsWithOwner = initdata.data.map(item => ({
        ...item,
        owner: demoUser ? demoUser._id : null
    }));
    await listing.insertMany(listingsWithOwner);
    console.log(`Successfully seeded ${listingsWithOwner.length} listings (including Indian hotels & hostels)!`);
    process.exit(0);
};

initDB().catch(err => {
    console.error("Initialization error:", err);
    process.exit(1);
});
