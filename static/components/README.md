# कार्ड की तस्वीरें / Card artwork

नौ फ़ाइलें, हर एक **512 × 512**, WebP। नाम वही रखें — कोड इन्हीं नामों से
तस्वीरें ढूँढता है। बस फ़ाइल बदल दें, कुछ और करने की ज़रूरत नहीं।

Nine files, each **512 × 512**, WebP. Keep the filenames — the code looks them
up by name. Just replace the file; nothing else to edit.

| फ़ाइल / File | किसके लिए / Used for | सुझाव / Suggested subject |
| --- | --- | --- |
| `diamond.webp` | चित्तर पत्थर कार्ड और टोकन | संगमरमर / marble slab |
| `gold.webp` | सोना कार्ड और टोकन | सोने की ईंटें / gold ingots |
| `silver.webp` | चाँदी कार्ड और टोकन | चाँदी की ईंटें / silver ingots |
| `cloth.webp` | बांधेज का कपड़ा | बांधनी बुनाई / bandhani cloth |
| `spice.webp` | नमकीन | जोधपुरी नमकीन / snacks |
| `leather.webp` | मोची का चमड़ा | जूती-चमड़ा / mojari leather |
| `camel.webp` | गाय कार्ड और समूह | गाय / camel |
| `seal.webp` | मुहर | मुहर या पदक / medallion |
| `card-back.webp` | गड्डी, छिपे कार्ड, बोनस टोकन | दोहरावदार पैटर्न / pattern |

## टिप / Tips

- तस्वीर के नीचे ~15% हिस्सा शांत रखें — वहाँ UI कार्ड का नाम लिखता है।
- पारदर्शी (transparent) PNG/WebP सबसे अच्छा बैठता है।
- रंग बदलने हैं तो `src/theme.css` में `--good-*` variables देखें।
- **प्रकाशित कार्ड आर्ट, लोगो या लेआउट का इस्तेमाल न करें** — वे प्रकाशक के हैं।
  अपनी कला बनवाएँ या खुद बनाएँ।

## कार्ड का फ़्रेम / Card frame

सारे कार्ड पर एक जैसा फ़्रेम, कोना और छाया `src/theme.css` के `--radius`,
`--shadow`, `--brass` से आता है — अलग-अलग स्रोत की तस्वीरें भी एक जैसी दिखेंगी।

`coin.webp` — 512 × 512 coin icon used beside coin counts in Jodhana Bazaar.
