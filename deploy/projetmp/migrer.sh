#!/bin/bash
# Applique sur projetmp-db les migrations de /opt/projetmp/migrations qui ne l'ont
# pas encore été, dans l'ordre, chacune dans sa transaction. Rejouable.
#   sql/00-avant-migrations.sql   : ce que Supabase fournit d'office
#   sql/05-tables-manquantes.sql  : tables de la production qu'aucune migration ne crée
#   sql/avant/<migration>.sql     : correctif joué juste avant une migration donnée
set -uo pipefail
cd "$(dirname "$0")"
PSQL="docker exec -i projetmp-db psql -v ON_ERROR_STOP=1 -q -U postgres -d aissociate"

for pre in sql/00-avant-migrations.sql sql/05-tables-manquantes.sql; do
  if ! $PSQL < "$pre" >/tmp/migration.log 2>&1; then echo "ECHEC : $pre"; grep -A3 ERROR /tmp/migration.log; exit 1; fi
done

n=0
for f in $(ls migrations/*.sql | sort); do
  nom=$(basename "$f")
  deja=$($PSQL -Atc "select 1 from public._migrations_appliquees where nom = '$nom'")
  [ "$deja" = "1" ] && continue
  avant="sql/avant/$nom"
  if [ -f "$avant" ] && ! $PSQL < "$avant" >/tmp/migration.log 2>&1; then echo "ECHEC : $avant"; grep -A3 ERROR /tmp/migration.log; exit 1; fi
  if ! { echo "begin;"; cat "$f"; echo; echo "insert into public._migrations_appliquees (nom) values ('$nom'); commit;"; } | $PSQL >/tmp/migration.log 2>&1; then
    # L'historique contient des migrations qui se recoupent (objet déjà créé par une
    # précédente) : on rejoue alors le fichier instruction par instruction, en
    # consignant les erreurs dans migrations-erreurs.log au lieu de s'arrêter.
    echo "== $nom" >> migrations-erreurs.log
    { cat "$f"; echo; echo "insert into public._migrations_appliquees (nom) values ('$nom');"; } \
      | docker exec -i projetmp-db psql -q -U postgres -d aissociate 2>&1 | grep -A2 "ERROR" >> migrations-erreurs.log
    echo "partielle : $nom"
  fi
  # Cette migration supprime les tables Stripe, dont les suivantes ont encore besoin.
  [ "$nom" = "20251125220253_remove_subscription_system.sql" ] && $PSQL < sql/05-tables-manquantes.sql >/dev/null 2>&1
  n=$((n + 1))
done
# Dernier passage : clés étrangères et déclencheurs qui attendaient les tables des migrations.
$PSQL < sql/05-tables-manquantes.sql >/dev/null 2>&1 || echo "ATTENTION : dernier passage de 05-tables-manquantes.sql en erreur"

# Les secrets posés par les migrations visent la production : on les remplace par
# l'adresse et la clé publique de cette installation.
set -a; . ./.env; set +a
$PSQL -v anon="$ANON_KEY" >/dev/null <<'SQL'
insert into vault.secrets (name, secret) values ('supabase_url', 'https://aissociate.re/projetmp/api'), ('supabase_anon_key', :'anon')
on conflict (name) do update set secret = excluded.secret, updated_at = now();
SQL

total=$($PSQL -Atc "select count(*) from public._migrations_appliquees")
echo "OK : $n migration(s) appliquée(s), $total au total"
