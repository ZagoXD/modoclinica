"use client";

import {
  type CSSProperties,
  Fragment,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { Icon } from "../atoms";

type Art = "agenda" | "paciente" | "acesso";

const slides: Array<{ lead: string; mark: string; text: string; art: Art }> = [
  {
    lead: "A agenda do dia,",
    mark: "sem papel.",
    text: "Consultas por dentista e unidade, com a situação de cada uma à vista de quem está na recepção.",
    art: "agenda",
  },
  {
    lead: "Cada paciente",
    mark: "num só lugar.",
    text: "Contatos, responsáveis, notas internas e histórico de consultas na mesma ficha.",
    art: "paciente",
  },
  {
    lead: "O acesso certo",
    mark: "para cada perfil.",
    text: "Recepção, dentistas e administração veem só o que precisam, com registro de cada acesso.",
    art: "acesso",
  },
];

/** Duração de cada cena; a barra de progresso é quem avança o carrossel. */
const sceneLife = 7000;

const order = (i: number) => ({ "--i": i }) as CSSProperties;

/* Ilustrações com dados fictícios, só para apresentar o produto. */
function AgendaArt() {
  const rows = [
    ["08:30", "Avaliação", "Dra. Lima", "Confirmada", "success"],
    ["09:15", "Limpeza", "Dr. Prado", "Agendada", "info"],
    ["10:00", "Retorno", "Dra. Lima", "Em atendimento", "warning"],
  ];
  return (
    <div className="stage-card">
      <div className="stage-card-head">
        <b>Hoje na clínica</b>
        <span>3 consultas</span>
      </div>
      <ul className="stage-rows">
        {rows.map(([time, what, who, state, tone], i) => (
          <Fragment key={time}>
            {i === 1 ? <li className="stage-now" /> : null}
            <li style={order(i)}>
              <time>{time}</time>
              <span>
                <b>{what}</b>
                <small>{who}</small>
              </span>
              <em className={"stage-pill stage-" + tone}>{state}</em>
            </li>
          </Fragment>
        ))}
      </ul>
    </div>
  );
}

function PatientArt() {
  return (
    <div className="stage-card">
      <div className="stage-person">
        <span className="stage-avatar">MS</span>
        <span>
          <b>Marina Souza</b>
          <small>Paciente desde 2024</small>
        </span>
      </div>
      <div className="stage-chips">
        {["Convênio Sorriso", "Prefere WhatsApp", "Responsável: Paulo"].map(
          (chip, i) => (
            <span key={chip} style={order(i)}>
              {chip}
            </span>
          ),
        )}
      </div>
      <ul className="stage-rows stage-history">
        {[
          ["12 nov", "Restauração concluída"],
          ["28 out", "Avaliação inicial"],
        ].map(([day, what], i) => (
          <li key={day} style={order(i + 1)}>
            <time>{day}</time>
            <span>
              <b>{what}</b>
            </span>
            <Icon name="check" className="stage-done" />
          </li>
        ))}
      </ul>
    </div>
  );
}

function AccessArt() {
  const roles = [
    ["Recepção", "Agenda e pacientes"],
    ["Dentista", "A própria agenda"],
    ["Administração", "Clínica inteira"],
  ];
  return (
    <div className="stage-card">
      <div className="stage-card-head">
        <b>Perfis de acesso</b>
        <span className="stage-shield">
          <Icon name="escudo" />
        </span>
      </div>
      <ul className="stage-rows stage-roles">
        {roles.map(([role, scope], i) => (
          <li key={role} style={order(i)}>
            <span>
              <b>{role}</b>
              <small>{scope}</small>
            </span>
            <span className="stage-switch" aria-hidden="true" />
          </li>
        ))}
      </ul>
    </div>
  );
}

const scenes = { agenda: AgendaArt, paciente: PatientArt, acesso: AccessArt };

/**
 * Palco de marca das telas de acesso: cenas do produto em carrossel, com o
 * fundo em ameixa noturna derivando devagar. Avança sozinho, pausa com o foco
 * do teclado ou com a aba escondida e aceita deslizar no toque. Com movimento
 * reduzido, só troca pelos controles.
 */
export function AccessStage() {
  const [current, setCurrent] = useState(0);
  const [hidden, setHidden] = useState(false);
  const [focused, setFocused] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const go = (n: number) => setCurrent((n + slides.length) % slides.length);

  useEffect(() => {
    const sync = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  function down(event: PointerEvent) {
    if (event.pointerType === "mouse") return;
    touch.current = { x: event.clientX, y: event.clientY };
  }
  function up(event: PointerEvent) {
    const start = touch.current;
    touch.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4)
      go(current + (dx < 0 ? 1 : -1));
  }

  return (
    <section
      className="stage"
      aria-roledescription="carrossel"
      aria-label="Conheça o Modo Clínica"
      style={{ "--stage-life": sceneLife + "ms" } as CSSProperties}
      onFocus={(event) =>
        setFocused((event.target as HTMLElement).matches(":focus-visible"))
      }
      onBlur={() => setFocused(false)}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={() => (touch.current = null)}
    >
      <div className="stage-backdrop" aria-hidden="true">
        <span className="stage-blob" />
        <span className="stage-blob stage-blob-2" />
        <span className="stage-ring" />
        <span className="stage-ring stage-ring-2" />
      </div>
      <div className="stage-scene" aria-hidden="true">
        {slides.map((slide, i) => {
          const Scene = scenes[slide.art];
          return (
            <div
              key={slide.art}
              className="stage-art"
              data-active={i === current}
            >
              <Scene />
            </div>
          );
        })}
      </div>
      <div className="stage-copy">
        {slides.map((slide, i) => (
          <div
            key={slide.art}
            className="stage-slide"
            data-active={i === current}
            role="group"
            aria-roledescription="cena"
            aria-label={`${i + 1} de ${slides.length}`}
            inert={i !== current}
          >
            <h2>
              <span className="stage-line">{slide.lead}</span>{" "}
              <span className="stage-line stage-mark">
                {slide.mark}
                <svg
                  viewBox="0 0 200 14"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path
                    d="M3 9 C 44 3, 96 4, 140 7 S 186 10, 197 5"
                    pathLength={1}
                  />
                </svg>
              </span>
            </h2>
            <p>{slide.text}</p>
          </div>
        ))}
        <div className="stage-controls">
          <button
            type="button"
            className="stage-nav"
            aria-label="Cena anterior"
            onClick={() => go(current - 1)}
          >
            <Icon name="anterior" />
          </button>
          <div className="stage-pills">
            {slides.map((slide, i) => (
              <button
                key={slide.art}
                type="button"
                className="stage-pill-button"
                aria-label={`Mostrar cena ${i + 1} de ${slides.length}`}
                aria-current={i === current || undefined}
                data-active={i === current}
                onClick={() => go(i)}
              >
                {i === current ? (
                  <span
                    key={current}
                    className="stage-progress"
                    data-paused={hidden || focused}
                    onAnimationEnd={(event) => {
                      if (event.animationName === "stage-progress")
                        go(current + 1);
                    }}
                  />
                ) : null}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="stage-nav"
            aria-label="Próxima cena"
            onClick={() => go(current + 1)}
          >
            <Icon name="proximo" />
          </button>
        </div>
      </div>
    </section>
  );
}
