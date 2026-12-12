## Qué cambia

<!-- Resumen corto. Historia relacionada, por ejemplo HU13. -->

## Verificación

- [ ] Backend: `ruff check .`, `ruff format .` y `pytest --cov` (mínimo 90 %)
- [ ] Frontend (dentro de `frontend/`): `npm run lint`, `npm run typecheck`, `npm test` (mínimo 80 %) y `npm run build`
- [ ] Sin claves ni secretos en el código, en `NEXT_PUBLIC_*` ni en capturas
- [ ] No cambia zonas protegidas (chunking, `TOP_K`, umbral, System Prompt, banco de preguntas, reportes), o se avisó antes
- [ ] `CHANGELOG.md` actualizado si el cambio es visible
