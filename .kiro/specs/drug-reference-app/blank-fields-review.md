# Review of blank fields in `data/substances.csv` (task 2.5)

For human confirmation. The notes in `data/pharmacological-basics/final-quiz-review.md` state none of these three fields for any drug, so every filled value below comes from general pharmacology knowledge and is not traceable to the notes. Please confirm or revert.

## `origin_type` filled (28 of 31)

| Value | Substances | Basis |
|---|---|---|
| `synthetic` | methotrexate, prednisone, ibuprofen, acetaminophen, gabapentin, amitriptyline, propofol, ciprofloxacin, remdesivir, terbinafine, metronidazole, triamcinolone, diazepam, alendronate, phenylephrine, albuterol, salmeterol, atorvastatin, furosemide, spironolactone, carvedilol, clonidine, metoprolol, warfarin, apixaban | Manufactured by chemical synthesis. Prednisone and triamcinolone are synthetic corticosteroids. |
| `semi_synthetic` | amoxicillin | Chemically modified penicillin, a fermentation-derived beta-lactam. |
| `semi_synthetic` | simvastatin | Made by chemical modification of lovastatin, a fungal fermentation product. Worth a second look. |
| `plant` | digoxin | Extracted from Digitalis lanata (foxglove). |

## `origin_type` left blank

- oseltamivir-phosphate: commercial synthesis starts from a natural precursor (shikimic acid or a synthetic route), so `synthetic` vs `semi_synthetic` is uncertain.
- amoxicillin-clavulanate: combination of a semi-synthetic penicillin and a fermentation-derived inhibitor (clavulanate). A single value does not fit.
- alteplase: recombinant protein. The allowed values (`synthetic | plant | fungal | semi_synthetic`) have no fit. Needs a spec decision (for example a `biologic` value).

## `is_psychoactive`: all 31 left blank

"Psychoactive" has no fixed clinical definition here. Several drugs are clear candidates for `true` (diazepam, propofol, gabapentin, amitriptyline, clonidine), and many are clearly `false`, but the notes do not say, and the cutoff (any CNS effect vs. recreational or mind-altering use) needs a human decision. Fill once a definition is agreed.

## `scientific_name`: all 31 left blank

The spec example uses a chemical (IUPAC-style) name for psilocybin, but the convention is not defined (INN, IUPAC, or Latin species name for plant-derived drugs). Not filled to avoid guessing. Digoxin's source species, Digitalis lanata, is a candidate once the convention is set.
