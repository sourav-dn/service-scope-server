const express = require('express')
const cors = require('cors');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const { MongoClient, ServerApiVersion } = require('mongodb');
require('dotenv').config();

const app = express()
const port = process.env.PORT || 3000;

const { ObjectId } = require("mongodb");

app.use(cors({
    origin: [
        'http://localhost:5173',
        'https://b11a11-service-client-side-sourav-dn.netlify.app'
    ],
    credentials: true
}));
app.use(express.json());
app.use(cookieParser());

// JWT middleware
const verifyToken = (req, res, next) => {
    const token = req.cookies?.token;
    if (!token) return res.status(401).send({ message: 'Unauthorized' });
    jwt.verify(token, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
        if (err) return res.status(403).send({ message: 'Forbidden' });
        req.user = decoded;
        next();
    });
};

app.get('/', (req, res) => {
    res.send('This is ServiceScope!')
})



const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.7xrscoe.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
    serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
    }
});

async function run() {
    try {
        // Connect the client to the server	(optional starting in v4.7)
        // await client.connect();
        // Send a ping to confirm a successful connection
        // await client.db("admin").command({ ping: 1 });

        const serviceCollection = client.db("scopeService").collection("services");
        const reviewCollection = client.db("scopeService").collection("reviews");



        // JWT Login Route
        app.post('/jwt', (req, res) => {
            const user = req.body; // { email }
            const token = jwt.sign(user, process.env.ACCESS_TOKEN_SECRET, {
                expiresIn: '10h'
            });
            res
                .cookie('token', token, {
                    httpOnly: true,
                    secure: process.env.NODE_ENV === 'production',
                    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'strict'
                })
                .send({ success: true });
        });


        // Logout Route
        app.post('/logout', (req, res) => {
            res.clearCookie('token', {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'strict'
            }).send({ success: true });
        });


        app.get("/featured-services", async (req, res) => {
            try {
                const result = await serviceCollection.find().limit(6).toArray();
                res.send(result);
            } catch (err) {
                console.error("Error fetching services:", err.message);
                res.status(500).send({ error: err.message });
            }
        });

        app.get("/services", async (req, res) => {
            try {
                const result = await serviceCollection.find().sort({ addedDate: -1 }).toArray();
                res.send(result);
            } catch (err) {
                res.status(500).send({ error: "Failed to fetch all services" });
            }
        });


        app.delete("/services/:id", async (req, res) => {
            const id = req.params.id;
            const result = await serviceCollection.deleteOne({ _id: new ObjectId(id) });

            if (result.deletedCount === 0) {
                return res.status(404).send({ error: "Service not found" });
            }

            res.send({ message: "Service deleted" });
        });


        app.get("/serviceDetails/:id", async (req, res) => {
            const id = req.params.id;

            if (!ObjectId.isValid(id)) {
                return res.status(400).send({ error: "Invalid ID format" });
            }

            try {
                const result = await serviceCollection.findOne({ _id: new ObjectId(id) });
                if (!result) {
                    return res.status(404).send({ error: "Service not found" });
                }
                res.send(result);
            } catch (error) {
                console.error("Error in /serviceDetails/:id →", error.message);
                res.status(500).send({ error: "Internal Server Error" });
            }
        });


        // add services
        app.post("/services", async (req, res) => {
            const service = req.body;
            try {
                const result = await serviceCollection.insertOne(service);
                res.send({ insertedId: result.insertedId });
            } catch (error) {
                console.error("Insert failed:", error.message);
                res.status(500).send({ error: "Insert failed" });
            }
        });


        app.post("/reviews", verifyToken, async (req, res) => {
            const review = req.body;

            try {
                const result = await reviewCollection.insertOne(review);
                res.send({ insertedId: result.insertedId });
            } catch (err) {
                console.error("Failed to add review:", err.message);
                res.status(500).send({ error: "Review insert failed" });
            }
        });

        app.get("/reviews/:serviceId", async (req, res) => {
            try {
                const result = await reviewCollection
                    .find({ serviceId: req.params.serviceId })
                    .sort({ postedDate: -1 })
                    .toArray();

                res.send(result);
            } catch (err) {
                res.status(500).send({ error: "Review fetch failed" });
            }
        });

        app.get("/my-reviews", verifyToken, async (req, res) => {
            const email = req.query.email;

            if (req.user.email !== email) {
                return res.status(403).send({ message: "Forbidden access" });
            }

            try {
                const result = await reviewCollection.find({ userEmail: email }).toArray();
                res.send(result);
            } catch (err) {
                res.status(500).send({ error: "User reviews fetch failed" });
            }
        });


        // PUT route for updating a review by ID
        app.put("/reviews/:id", verifyToken, async (req, res) => {
            const { text, rating } = req.body;
            const reviewId = req.params.id;

            if (!ObjectId.isValid(reviewId)) {
                return res.status(400).send({ error: "Invalid review ID provided." });
            }

            try {
                const query = { _id: new ObjectId(reviewId) };
                const updateDoc = {
                    $set: {
                        text: text,
                        rating: rating
                    }
                };

                const result = await reviewCollection.updateOne(query, updateDoc);
                if (result.matchedCount === 0) {
                    return res.status(404).send({ error: "Review not found or you are not authorized to update it." });
                }
                res.status(200).send({ message: "Review updated successfully!", modifiedCount: result.modifiedCount });

            } catch (err) {
                console.error("Error updating review:", err);
                res.status(500).send({ error: "An internal server error occurred while updating the review.", details: err.message });
            }
        });


        app.delete("/reviews/:id", verifyToken, async (req, res) => {
            const reviewId = req.params.id;
            const result = await reviewCollection.deleteOne({ _id: new ObjectId(reviewId) });

            if (result.deletedCount === 0) {
                return res.status(404).send({ error: "Review not found" });
            }

            res.send({ message: "Review deleted" });
        });


        app.get("/my-services", verifyToken, async (req, res) => {
            const userEmail = req.query.email;
            console.log("Requested email:", userEmail);
            console.log("Verified user:", req.user);

            if (!req.user || req.user.email !== userEmail) {
                return res.status(403).send({ error: "Forbidden - Email mismatch" });
            }

            try {
                const result = await serviceCollection.find({ userEmail }).toArray();
                res.send(result);
            } catch (error) {
                console.error("DB Error:", error);
                res.status(500).send({ error: "Server error" });
            }
        });


        app.put("/services/:id", verifyToken, async (req, res) => {
            const id = req.params.id;
            const updated = req.body;

            if (!ObjectId.isValid(id)) {
                return res.status(400).send({ message: "Invalid service ID provided." });
            }
            try {
                const query = { _id: new ObjectId(id) };
                const updateDoc = { $set: updated };
                const result = await serviceCollection.updateOne(query, updateDoc);
                if (result.matchedCount === 0) {
                    return res.status(404).send({ message: "Service not found or unauthorized to update." });
                }
                res.status(200).send({ message: "Service updated successfully!", result });
            } catch (error) {
                console.error("Error updating service:", error);
                res.status(500).send({ message: "An internal server error occurred while updating the service.", error: error.message });
            }
        });



        app.get('/allService', async (req, res) => {
            const { sort, search, filter } = req.query;

            let query = {};
            let sortQuery = {};

            if (sort === "true") {
                sortQuery = { title: 1 };
            }

            if (search) {
                const regex = new RegExp(search, "i");
                query.$or = [
                    { title: regex },
                    { category: regex },
                    { companyName: regex }
                ];
            }

            if (filter && filter !== "All") {
                query.title = filter;
            }

            try {
                const result = await serviceCollection.find(query).sort(sortQuery).toArray();
                res.send(result);
            } catch (error) {
                res.status(500).send({ error: "Failed to fetch services" });
            }
        });


        // GET /service-count
        app.get("/service-count", async (req, res) => {
            try {
                const count = await serviceCollection.estimatedDocumentCount();
                res.send({ services: count });
            } catch (err) {
                res.status(500).send({ error: "Failed to get service count" });
            }
        });



        console.log("Pinged your deployment. You successfully connected to MongoDB!");
    } finally {
        // Ensures that the client will close when you finish/error
        // await client.close();
    }
}
run().catch(console.dir);


app.listen(port, () => {
    console.log(`ServiceScope app listening on port ${port}`)
})