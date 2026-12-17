<div align="center">

# 🃏 futuredeck

**Saca las cartas antes que tus usuarios.**

Una [Agent Skill](https://agentskills.io) que hace que Claude Code (y otros agentes de
programación) ensaye los próximos dos años de tu app *antes* de escribir el código —el pico
viral, el webhook duplicado, el compañero que se va, la factura de IA— y construya para que esas
cartas no la rompan.

[Instalar](#instalar) · [La baraja](#la-baraja-del-futuro) · [Cómo funciona](#cómo-funciona) · [Benchmark](#benchmark) · [Escáner](#el-escáner) · [English](README.md)

</div>

---

## El fallo que no está en ninguna línea

Pide a un agente de IA *«añade equipos a mi app de proyectos»*. Lo hará. El código funciona,
la demo funciona.

Lo que hace en silencio: mantener la regla vieja —*puedes abrir un proyecto si lo creaste tú*—
junto a la nueva —*o si estás en su equipo*—. Seis meses después un cliente saca a un empleado
de su equipo. **El empleado sigue abriendo todos los proyectos que creó.** Ninguna línea está
mal: se tomó una decisión sin pensarla.

Es lo que vimos en nuestro benchmark: sin futuredeck, el agente entregó justo eso, sin migrar
los proyectos existentes, con invitaciones que no caducan y sin tests. Con futuredeck, el mismo
modelo (Claude Sonnet 5.5) reconoció una **puerta de un solo sentido** (la organización de los
datos por equipos), jugó la carta *♥7 El compañero se va*, pasó cada proyecto a un equipo con una
migración por tandas, sacó el acceso solo de la pertenencia actual y escribió el test que
demuestra que quien sale recibe un 404. [Benchmark ↓](#benchmark)

Las apps hechas con IA rara vez mueren por una errata. Mueren por decisiones que nadie tomó a
propósito:

- la base de datos accesible desde el navegador, con una política que deja a cada usuario
  editar sus propios `credits`;
- una columna de rol que la interfaz respeta y el servidor nunca comprueba;
- un endpoint de IA de pago que cualquiera puede llamar, sin límite de salida, y un limitador que
  se apaga solo si se cae Redis;
- dinero guardado como decimales flotantes, créditos gastados con una carrera de lectura y escritura;
- sesiones en memoria: bien hasta el segundo servidor.

Y el error contrario: microservicios, Kafka y Kubernetes para 40 usuarios.

## La baraja del futuro

El corazón de futuredeck es un **pre-mortem con una baraja fija**: 30 cartas sacadas de lo que
de verdad les pasa a las apps en sus dos primeros años. Antes de que exista el código, el agente
juega las cartas que aplican contra el diseño y marca cada una ✓ aguanta · ⚠ duele · ✗ se rompe,
y arregla las ✗ mientras cuestan minutos.

| Palo | Cartas |
|---|---|
| ♠ **Crecimiento** | el pico viral · la tabla enorme · el segundo servidor · el cliente ballena |
| ♥ **Personas y confianza** | el usuario curioso · la clave filtrada · «borra mis datos» · el ejército de bots · el compañero nuevo · la dependencia desaparece · el compañero se va |
| ♦ **Dinero** | el webhook duplicado · el doble clic · el cambio de precio · la factura de IA · la pestaña cerrada · pagado ayer, reembolsado hoy |
| ♣ **Cambio** | llegan los equipos · el proveedor desaparece · el cliente antiguo · la restauración de las 3 de la mañana · el segundo país · la migración interrumpida · el móvil sin conexión · desplegar en hora punta |
| ★ **IA** | la inyección de prompt · el modelo cambia · el documento revocado · el chat maratón · el agente servicial |

## Cómo funciona

Cinco herramientas y tres modos; el agente elige el modo según lo que pidas.

| | |
|---|---|
| 🃏 **La baraja del futuro** | 30 cartas de ensayo, arriba. |
| 🚪 **Puertas de un solo sentido** | 20 decisiones caras de deshacer —base de datos, frontera navegador→datos, equipos, autenticación, dinero, archivos, IA de pago, **qué puede leer y hacer la IA**, **quién paga a quién**—, cada una con una opción por defecto aburrida y cuándo desviarse. |
| 🪜 **La escalera** | Un **suelo** obligatorio desde el primer commit (sin estado, indexado, paginado, autorizado, que falla cerrado) y peldaños que se suben **solo con un disparador medido**. Diseñar para ~10× la carga esperada y replantear antes de ~100× (Jeff Dean). |
| 🔎 **Trampas y lentes** | 37 errores que los agentes de IA cometen una y otra vez, y las preguntas de revisión por tecnología (Supabase, Firebase, Next.js, Express, FastAPI/Django, Stripe, apps de IA) que pillan lo que ningún escáner ve. |
| 🔔 **Cables trampa** | Las trampas peligrosas convertidas en tests pequeños, más un escáner, para que las reglas sigan cumpliéndose cuando acabe la conversación. |

**Construir** — encuadrar la carga con ≤5 preguntas sencillas (con respuesta por defecto) →
decidir las puertas → **ensayar la baraja** → escribir `ARCHITECTURE.md` → poner el suelo →
funcionalidades de punta a punta con una lista de 12 comprobaciones → puerta de calidad.

**Cambiar** — si el cambio abre una puerta de un solo sentido, se decide con calma y se juegan
hasta tres cartas; si no, se construye sin más.

**Auditar** — solo lectura: qué se ejecuta de verdad, lectura del código con las lentes,
verificación de los avisos del escáner, la baraja contra el código tal como está, e informe por
riesgo para usuarios y dinero, con lo que no se pudo verificar.

## Instalar

```
/plugin marketplace add alvarocalle2003-design/futuredeck
/plugin install futuredeck@futuredeck
```

o, en cualquier agente compatible con Agent Skills:

```bash
npx skills add alvarocalle2003-design/futuredeck
```

o copia `skills/futuredeck/` en `~/.claude/skills/`.

## Benchmark

Seis tareas realistas, mismo modelo (Claude Sonnet 5.5) con y sin la skill, corregidas **a
ciegas** (las respuestas se barajan como A/B antes de corregir) con 56 criterios objetivos.

| Tarea | Sin | Con futuredeck |
|---|---|---|
| **Cambiar** — añadir equipos; los proyectos existentes deben seguir funcionando | 3 / 7 | **7 / 7** |
| **Cambiar** — «Pregunta a la IA» sobre los documentos de la empresa (pgvector) | 6 / 9 | **8 / 9** |
| **Auditar** — repo real: [nextjs/saas-starter](https://github.com/nextjs/saas-starter) para equipos que pagan | 6 / 9 | **8 / 9** |
| **Auditar** — app de Lovable + Supabase con 2.000 personas apuntadas | 8 / 9 | **9 / 9** |
| **Construir** — resúmenes de PDF pagados con créditos de Stripe | 10 / 11 | **11 / 11** |
| **Auditar** — app de notas hecha con vibe coding | 11 / 11 | 11 / 11 |
| **Total** | 44 / 56 (79 %) | **54 / 56 (96 %)** |

Cuesta tiempo: de media +134 s y +42 % de tokens por tarea. Una ejecución por configuración: es
orientativo, no estadística.

## El escáner

Un solo archivo, **sin dependencias**, Node ≥ 18.3, solo lectura. **Calibrado con 17 apps open
source reales** (LibreChat, Open WebUI, Documenso, el chatbot y los starters de Vercel, la
plantilla de FastAPI, Healthchecks y seis apps generadas con Lovable), revisando a mano cada aviso
grave: los avisos graves que eran problemas reales pasaron de ~2 % a ~89 %.

```bash
node skills/futuredeck/scripts/futuredeck-scan.mjs ./mi-app
```

Es un cable trampa, no una auditoría de seguridad: los peores fallos de nuestras pruebas salieron
de leer el código con las lentes, y por eso la skill nunca da por segura una app solo porque el
escáner no encuentre nada.

## Licencia

MIT © Álvaro Calle
