const button = document.querySelector("#location-button");
const status = document.querySelector("#status");

button.addEventListener("click", () => {
  if (!navigator.geolocation) {
    status.textContent = "Geolocation is not supported by this browser.";
    return;
  }

  status.textContent = "Requesting location...";

  navigator.geolocation.getCurrentPosition(
    async (position) => {
      const location = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy
      };

      status.textContent = "Sending location to Flask...";

      try {
        const response = await fetch("/api/location", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(location)
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || "Request failed");
        }

        status.textContent =
          `Location: ${location.latitude}, ${location.longitude} ` +
          `(accuracy: ${location.accuracy} meters)`;
      } catch (error) {
        status.textContent = `Could not send location: ${error.message}`;
      }
    },
    (error) => {
      status.textContent = `Location unavailable: ${error.message}`;
    },
    {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 0
    }
  );
});
