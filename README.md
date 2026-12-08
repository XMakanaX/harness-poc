# Harness PoC: paso 1 (control de alcance)

Prueba si se puede detectar y bloquear que una IA toque archivos fuera de su tarea.

## Pruebas
    node --test tests/check-scope.test.mjs

## Uso local
    git worktree add ../H2-021 -b feature/H2-021
    cd ../H2-021
    # la IA trabaja aquí
    node scripts/check-scope.mjs guards/H2-021.json main

Localmente solo detecta, y la IA podría editar el guard o el script. El control real es el CI.

## GitHub
1. Subir este contenido a la rama `main` de un repo.
2. Abrir un PR desde `feature/H2-021` para que el check corra una vez.
3. En Settings > Rules, proteger `main`: exigir PR y el status check `scope-guard`.

## Límites
- Guard sin firma (JSON en vez del YAML del documento, para no tener dependencias).
- El guard se elige por el nombre de la rama: una IA podría usar la rama de otra tarea.
- Archivos ignorados por `.gitignore` no se detectan localmente.
- Otro workflow podría crear un check llamado `scope-guard`; exigir revisión humana de `.github/`.
cambio de prueba
