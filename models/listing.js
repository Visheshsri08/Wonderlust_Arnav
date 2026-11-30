//first model
const mongoose = require("mongoose");
const Schema = mongoose.Schema;    //so we dont write mongoose.schema again and again
const listingSchema = new Schema({
    title:{
        type:String,
        required:true,
    },
    description:String,
    image:{
        filename :
        {type:String},
        url:{type:String}
    },
    price:Number,
    location:String,
    country:String,
    coordinates: {
        lat: { type: Number, default: 20.5937 },
        lng: { type: Number, default: 78.9629 }
    },

    reviews: [{      //each listing will have review and as for one hotel there can be multiple reviews so we use array here
           type:Schema.Types.ObjectId,   //that is each item in this array will be  an object id i.e. not full review content its just the review id that is in which particular listing/hotel this review is created
           ref:"Review"   //refering to review model i.e. this tells mongoose which collection/model that objID refers to(this sets up relationship between listing and review model)
                          //now objid yhaa array mae store hogi and vhi obj id review vaaley DB mae bhi store hogi uss review ke saath jo iss particular listing mae create kra tha
        }],

    owner: {
        type: Schema.Types.ObjectId,
        ref: "User"
    },
    category: {
        type: String,
        enum: ["Trending","Rooms","Iconic cities","Cabins","Castles","Farms","Tree House","Mountains","Arctic","Domes","Camping","Beach","Luxury","Lake"]
    },
    amenities: [String],
    maxGuests: {
        type: Number,
        default: 2
    },
    bedrooms: {
        type: Number,
        default: 1
    },
    bathrooms: {
        type: Number,
        default: 1
    },
    propertyType: {
        type: String,
        enum: ["Hotel","Apartment","Villa","Cottage","Cabin","Resort","Hostel","Guest House"]
    },
    checkInTime: {
        type: String,
        default: "14:00"
    },
    checkOutTime: {
        type: String,
        default: "11:00"
    },
    cancellationPolicy: {
        type: String,
        enum: ["Flexible","Moderate","Strict"],
        default: "Moderate"
    },
    isAvailable: {
        type: Boolean,
        default: true
    },
    rating: {
        type: Number,
        default: 0
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

//now using above schema we create our model
const listing = mongoose.model("listing",listingSchema);  //now we export this listing model in app.js 
module.exports = listing;
