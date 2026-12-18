# Méthodologie de PortfolioLab (document de démonstration)

## Valorisation
Chaque ligne est valorisée au cours de clôture du jour ; à défaut, au dernier cours connu dans les cinq jours ouvrés
précédents. Au-delà, la valorisation échoue plutôt que d'utiliser un cours périmé. La trésorerie s'ajoute aux titres.

## Performance
La performance publiée est le rendement pondéré par le temps (TWR) : les versements et les retraits sont neutralisés,
pour mesurer la gestion et non les apports. Elle est comparée à un ETF MSCI World, l'indice de référence du projet.

## Risque
La volatilité est l'écart-type des rendements quotidiens, annualisé sur 252 jours. Le max drawdown est la plus forte
baisse depuis un plus haut. Une ligne qui dépasse 40 % du portefeuille est considérée comme une concentration à surveiller.

## Rapports
Le rapport mensuel est calculé par le code. L'IA rédige seulement le commentaire, à partir des chiffres calculés,
et l'utilisateur le valide avant archivage.
