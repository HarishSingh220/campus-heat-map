from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

@app.get("/")
def index():
    return render_template("index.html")


@app.post("/api/location")
def receive_location():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON"}), 400

    latitude = data.get("latitude")
    longitude = data.get("longitude")
    accuracy = data.get("accuracy")

    if (
        not isinstance(latitude, (int, float))
        or isinstance(latitude, bool)
        or not isinstance(longitude, (int, float))
        or isinstance(longitude, bool)
    ):
        return jsonify({"error": "Latitude and longitude are required"}), 400

    if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
        return jsonify({"error": "Coordinates are outside valid ranges"}), 400

    if accuracy is not None and (
        not isinstance(accuracy, (int, float))
        or isinstance(accuracy, bool)
        or accuracy < 0
    ):
        return jsonify({"error": "Accuracy must be a positive number"}), 400

    print(
        f"Location received: latitude={latitude}, "
        f"longitude={longitude}, accuracy={accuracy}"
    )

    return jsonify(
        {
            "status": "Location received",
            "latitude": latitude,
            "longitude": longitude,
            "accuracy": accuracy,
        }
    )


if __name__ == "__main__":
    app.run(host="0.0.0.0", debug=True)
