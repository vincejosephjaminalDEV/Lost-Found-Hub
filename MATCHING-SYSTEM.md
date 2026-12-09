# FoundIt Automated Item Matching

## What it does

- When a student opens **My Reports**, each active Lost report is compared against all currently Active Found reports in the database, including both community reports and Office Branch reports.
- Matching is calculated on the server using the current form fields: item name (30%), category (20%), description (25%), location (15%), and date proximity (10%). Missing comparable fields are excluded from the denominator.
- Results below 60% are hidden. Results are sorted from highest score to lowest.
- When a new Found report is submitted, active Lost reports are checked and the owners receive an in-app notification when similarity is at least 60%.
- Claimed, resolved, and otherwise non-Active found reports are excluded. A similarity score is only a suggestion; it does not verify ownership or alter the claim workflow.

## Current branch data limitation

The existing project schema has a `source` value (`community` or `office`) but no separate branch table or branch identifier. The current interface labels office listings as **Main Branch**. Matching includes every office-source record currently in the database, but distinct named office branches cannot be displayed until branch data is added to the project.

## Tests

Run the focused matcher tests with:

```bash
cd server
node --test test/item-matcher.test.js
```


## Local AI image matching (CLIP)

FoundIt can compare uploaded report photos using the local CLIP image-feature model `Xenova/clip-vit-base-patch32` through `@huggingface/transformers`.

- The Express server runs inference on the server CPU; no paid vision API is called and report images are not sent to an inference provider.
- Model files are downloaded from Hugging Face the first time an image needs analysis, then cached by Transformers.js. The first analysis therefore needs an internet connection and can take longer than later analyses.
- Image embeddings are stored in SQLite in `item_image_embeddings`, separately from item records. Existing databases receive this table through an additive migration.
- New uploads are queued for analysis in the background. The potential-matches endpoint also analyzes older uploaded photos on demand.
- When both reports have usable image embeddings, the ranking combines 60% text similarity and 40% visual similarity. If an image is missing or analysis fails, matching falls back to the text score.
- The visual percentage is a heuristic ranking score, not a probability or proof that two photos show the exact same physical object. Users must still verify ownership through the existing claim workflow.

### Setup

From the project root:

```bash
npm install
npm install --prefix server
npm install --prefix client
npm run dev
```

The local model is fetched automatically on first use. You can override the model ID with `FOUNDIT_CLIP_MODEL` in `server/.env`. The default model runs on CPU and may use substantial memory and disk space.

### Notes

- Uploading a clear, well-lit photo improves the usefulness of visual comparison.
- A matching report must have an uploaded image on both sides for visual similarity to be included.
- Model download or inference failures do not prevent report submission; text matching remains available.
