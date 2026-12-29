import os

from app import create_app

app = create_app()

if __name__ == "__main__":
    debug = os.getenv("FLASK_DEBUG", "").strip() == "1"
    app.run(debug=debug, port=5000)
