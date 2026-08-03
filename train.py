import os
import pandas as pd
import joblib

from sklearn.model_selection import train_test_split
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import Pipeline
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, r2_score


import pandas as pd

# Update data path to look inside the data folder
df = pd.read_csv('data/cleaned_food_delivery.csv')

# 1. Load Dataset
data_path = 'data/cleaned_food_delivery.csv'

if not os.path.exists(data_path):
    raise FileNotFoundError(f"Could not find dataset at {data_path}. Please check your data/ folder!")

df = pd.read_csv(data_path)
print(" Dataset loaded successfully!")
print("Columns found:", df.columns.tolist())

# 2. Separate Features (X) and Target (y)
X = df.drop(columns=['Delivery_Time_min'])
y = df['Delivery_Time_min']

# Define Column Groups
categorical_features = ['Weather', 'Traffic_Level', 'Time_of_Day', 'Vehicle_Type']
numerical_features = ['Distance_km', 'Preparation_Time_min', 'Courier_Experience_yrs']

# 3. Build Preprocessing Transformer
preprocessor = ColumnTransformer(
    transformers=[
        ('num', StandardScaler(), numerical_features),
        ('cat', OneHotEncoder(drop='first', handle_unknown='ignore'), categorical_features)
    ]
)

# 4. Create Machine Learning Pipeline
model_pipeline = Pipeline(steps=[
    ('preprocessor', preprocessor),
    ('regressor', RandomForestRegressor(n_estimators=100, random_state=42))
])

# 5. Train & Evaluate the Model
X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

print("\n Training Random Forest Model...")
model_pipeline.fit(X_train, y_train)

# Evaluate performance
y_pred = model_pipeline.predict(X_test)
mae = mean_absolute_error(y_test, y_pred)
r2 = r2_score(y_test, y_pred)

print("\n Model Evaluation Results:")
print(f"• Mean Absolute Error (MAE): {mae:.2f} minutes")
print(f"• R² Score: {r2:.2f}")

# 6. Save Model Artifact to Disk
os.makedirs('models', exist_ok=True)
output_model_path = 'models/delivery_pipeline.pkl'

joblib.dump(model_pipeline, output_model_path)
print(f"\n Model saved successfully as '{output_model_path}'!")