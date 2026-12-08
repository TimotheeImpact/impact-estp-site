```bash
curl -X POST "https://unongkmijrgveiwumrmt.supabase.co/functions/v1/offres" \
  -H "Authorization: Bearer imp_VOTRE_CLE" \
  -H "Content-Type: application/json" \
  -d '{
    "ref": "ADP-2027-042",
    "titre": "Stage ingénieur maintenance aéroportuaire",
    "titre_en": "Airport maintenance engineering internship",
    "type": "stage",
    "lieu": "Roissy-en-France",
    "duree": "6 mois",
    "debut": "Février 2027",
    "description": "Missions, profil recherché…",
    "lien": "https://careers.example.com/offres/042",
    "expire_le": "2027-01-31"
  }'
```
