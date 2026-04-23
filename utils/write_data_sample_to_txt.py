import pandas as pd

data_with_predictions = pd.read_parquet('reddit_context_predictions.parquet')

sample_json = str(data_with_predictions.sample(10).to_json())

with open('data_sample.txt', 'w') as f:
    f.write(sample_json)
