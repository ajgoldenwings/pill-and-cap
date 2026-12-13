# Review of seeded medical uses and evidence status (task 15)
For human confirmation. The uses come from `substances.csv` (course notes). The notes do not state an evidence status, so every `evidence_status` in `data/substance_medical_uses.csv` is a classification from general pharmacology knowledge, not traceable to the notes. All rows cite the source `curated-medical-uses`, which says it requires clinician verification. Please confirm or change each row.

Rule used: `approved` when the use matches an indication on the drug's regulatory label (US). `clinical_trial` when the use is supported by trial evidence or guidelines but is not a labeled indication for that substance (off-label). Nothing is `traditional`.

## Marked `clinical_trial` (off-label for this substance)
| Substance | Use | Why |
|---|---|---|
| amitriptyline | Headache prevention; Migraine prevention; Tension-type headache prevention | Labeled for depression. Headache and migraine prevention is established off-label use. |
| gabapentin | Restless legs syndrome | Gabapentin enacarbil (a different product) is labeled for RLS, not gabapentin. |
| gabapentin | Diabetic nerve pain | Labeled for postherpetic neuralgia; diabetic neuropathy use is off-label. |
| metronidazole | Giardiasis | Labeled for trichomoniasis, amebiasis and anaerobic infections; giardiasis is off-label. |
| prednisone | Immunosuppression in organ transplantation | Labeled indications are inflammatory and autoimmune conditions; transplant use is standard but off-label. |

## Marked `approved`, worth a second look
| Substance | Use | Concern |
|---|---|---|
| phenylephrine | Nasal congestion from the common cold; Sinusitis | Oral phenylephrine is an OTC-monograph decongestant, but the FDA advisory committee (2023) found oral doses ineffective. Approved status describes the label, not the evidence. |
| terbinafine | Fungal skin infections; Tinea | Oral terbinafine is labeled for onychomycosis (and tinea capitis granules); skin tinea is a topical-product indication. |
| diazepam | Muscle strain | Label covers skeletal muscle spasm from local pathology or trauma, not "strain" by name. |
| gabapentin | Neuropathic pain | Label names postherpetic neuralgia, a subtype. |
| albuterol | COPD | Label covers bronchospasm in reversible obstructive airway disease. |
| acetaminophen | Toothache; Muscle aches; Headache | OTC label wording differs by product. |
| simvastatin, oseltamivir, alteplase, others | all | Not reviewed individually beyond the label's main indications. |
