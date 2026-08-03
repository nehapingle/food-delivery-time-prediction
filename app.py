from flask import Flask, render_template, request, jsonify
import pandas as pd
import joblib
from datetime import datetime, timedelta

app = Flask(__name__)

# Load trained ML pipeline
try:
    pipeline = joblib.load('models/delivery_pipeline.pkl')
    print("✅ Model loaded successfully!")
except Exception as e:
    print(f"❌ Error loading model: {e}")
    pipeline = None

@app.route('/')
def home():
    """Renders the Customer Website UI."""
    return render_template('index.html')

@app.route('/predict', methods=['POST'])
def predict():
    try:
        if not pipeline:
            return jsonify({'success': False, 'error': 'Model pipeline file missing or failed to load.'}), 500

        data = request.get_json(silent=True) or request.form

        if not data:
            return jsonify({'success': False, 'error': 'No input data provided.'}), 400

        # Extract values from request
        distance = float(data.get('distance', 5.0))
        weather = str(data.get('weather', 'Clear'))
        traffic = str(data.get('traffic', 'Medium'))
        time_of_day = str(data.get('time_of_day', 'Evening'))
        vehicle = str(data.get('vehicle', 'Scooter'))
        prep_time = int(float(data.get('prep_time', 15)))
        experience = float(data.get('experience', 3.0))

        # Create dictionary mapping possible feature variations
        raw_dict = {
            'Distance_km': distance,
            'distance': distance,
            'Weather': weather,
            'weather': weather,
            'Traffic_Level': traffic,
            'Traffic': traffic,
            'traffic': traffic,
            'Time_of_Day': time_of_day,
            'time_of_day': time_of_day,
            'Vehicle_Type': vehicle,
            'Vehicle': vehicle,
            'vehicle': vehicle,
            'Preparation_Time_min': prep_time,
            'prep_time': prep_time,
            'Courier_Experience_yrs': experience,
            'experience': experience
        }

        # Dynamically extract feature names expected by the trained pipeline
        if hasattr(pipeline, 'feature_names_in_'):
            feature_names = list(pipeline.feature_names_in_)
            input_data = {col: raw_dict.get(col, raw_dict.get(col.lower())) for col in feature_names}
            input_df = pd.DataFrame([input_data])
        else:
            # Fallback if pipeline doesn't store feature names
            input_df = pd.DataFrame([{
                'Distance_km': distance,
                'Weather': weather,
                'Traffic_Level': traffic,
                'Time_of_Day': time_of_day,
                'Vehicle_Type': vehicle,
                'Preparation_Time_min': prep_time,
                'Courier_Experience_yrs': experience
            }])

        # Predict total delivery duration
        raw_pred = pipeline.predict(input_df)[0]
        predicted_min = int(round(raw_pred))

        arrival_time = (datetime.now() + timedelta(minutes=predicted_min)).strftime("%I:%M %p")
        transit_time = max(0, predicted_min - prep_time)

        alerts = []
        if traffic.lower() == 'high':
            alerts.append("⚠️ Heavy traffic detected on route.")
        if weather.lower() in ['rainy', 'snowy', 'foggy']:
            alerts.append(f"🌧️ Weather alert ({weather}): Couriers driving with caution.")

        return jsonify({
            'success': True,
            'predicted_time_min': predicted_min,
            'estimated_arrival': arrival_time,
            'prep_time': prep_time,
            'transit_time': transit_time,
            'alerts': alerts
        })

    except Exception as e:
        print("❌ Prediction Error:", str(e))
        return jsonify({'success': False, 'error': str(e)}), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)

    import requests

# OpenWeatherMap API configuration (Free API key)
# You can use your own key from openweathermap.org or use this placeholder demo key
WEATHER_API_KEY = "bd5e378503939ddaee76f12ad7a97608" 

@app.route('/get-live-context', methods=['GET'])
def get_live_context():
    """Fetches real-time weather and calculates live traffic based on current time."""
    city = request.args.get('city', 'Mumbai')
    
    # 1. Fetch Real Weather via OpenWeatherMap API
    weather_condition = "Clear"
    try:
        url = f"http://api.openweathermap.org/data/2.5/weather?q={city}&appid={WEATHER_API_KEY}&units=metric"
        response = requests.get(url, timeout=3)
        if response.status_code == 200:
            weather_data = response.json()
            main_weather = weather_data['weather'][0]['main'].lower()
            
            if 'rain' in main_weather or 'drizzle' in main_weather:
                weather_condition = "Rainy"
            elif 'fog' in main_weather or 'mist' in main_weather or 'haze' in main_weather:
                weather_condition = "Foggy"
            elif 'snow' in main_weather:
                weather_condition = "Snowy"
            else:
                weather_condition = "Clear"
    except Exception as e:
        print("Weather API Timeout/Error, using fallback:", e)

    # 2. Determine Live Traffic & Time of Day automatically from current server time
    now = datetime.now()
    hour = now.hour

    if 7 <= hour < 12:
        time_of_day = "Morning"
    elif 12 <= hour < 17:
        time_of_day = "Afternoon"
    elif 17 <= hour < 22:
        time_of_day = "Evening"
    else:
        time_of_day = "Night"

    # Peak rush hours (8-10 AM, 1 filter lunch 1-2 PM, peak dinner 7-9 PM)
    if hour in [8, 9, 13, 19, 20, 21]:
        traffic_level = "High"
    elif hour in [7, 10, 12, 14, 18, 22]:
        traffic_level = "Medium"
    else:
        traffic_level = "Low"

    return jsonify({
        'success': True,
        'city': city,
        'weather': weather_condition,
        'traffic': traffic_level,
        'time_of_day': time_of_day
    })