"use client";

import { useState, type ReactNode } from "react";

import { DEFINITIONS, tileHint } from "@/lib/copy";
import { beforeLabel, formatCount, formatDay, inWindow, versusLabel } from "@/lib/format";
import type { OverviewResponse, RosterPerson } from "@/lib/types";
import type { Window } from "@/lib/windows";

import { useAsk } from "./ask-context";
import { AskIcon } from "./AskIcon";
import { AskStrip } from "./AskStrip";
import { BarChart, Sparkline } from "./BarChart";
import { ChangePill } from "./ChangePill";
import { InfoTip } from "./InfoTip";
import { PeopleTable } from "./PeopleTable";

type Kpi = "active" | "outputs" | "errors" | "missing";

const UNIT_WORD = { hour: "hour", day: "day" } as const;

/** The question a row asks for you. Written as a person would ask it. */
function questionAbout(tool: string, window: Window): string {
  return `How is the ${tool} doing ${inWindow(window)}?`;
}

/**
 * A table row about one tool. With a live model connected the whole row asks the
 * assistant about that tool: the name is the button a keyboard and a screen reader
 * reach, with a small "Ask" cue beside it, and a press anywhere on the row does the
 * same. In demo mode it is a plain row, because a question written on the spot has
 * no recorded answer.
 */
function ToolRow({ name, note, window, children }: { name: string; note?: string; window: Window; children: ReactNode }): ReactNode {
  const { ask, live } = useAsk();
  if (!live) {
    return (
      <tr role="row">
        <th role="rowheader" scope="row">
          <span className="cell-name">{name}</span>
          {note ? <small>{note}</small> : null}
        </th>
        {children}
      </tr>
    );
  }
  const question = questionAbout(name, window);
  return (
    <tr role="row" className="tool-ask" onClick={() => ask(question)}>
      <th role="rowheader" scope="row">
        <button
          className="cell-name ask-link"
          type="button"
          title="Ask the assistant about this tool"
          onClick={(event) => {
            // The row would hear this press too, and ask twice.
            event.stopPropagation();
            ask(question);
          }}
        >
          {name}
          {/* For the eye: the button's title already says what it does. */}
          <span className="ask-cue" aria-hidden="true">
            <AskIcon />
            Ask
          </span>
        </button>
        {note ? <small>{note}</small> : null}
      </th>
      {children}
    </tr>
  );
}

function Roll({ title, people, none }: { title: string; people: RosterPerson[]; none: string }): ReactNode {
  return (
    <div className="roll">
      <h3 className="sub">{title}</h3>
      {people.length === 0 ? (
        <p className="empty">{none}</p>
      ) : (
        <ul>
          {people.map((person) => (
            <li key={person.user_id}>
              <span>
                <span className="cell-name">{person.name}</span>
                <small>{person.client_name}</small>
              </span>
              <span className="pill">
                {person.last_seen === null ? "never logged in" : `last seen ${formatDay(person.last_seen)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The Overview: four numbers you can press, and under them the chart and the tables
 * behind whichever one is selected. Every figure is a field of the API's reply. This
 * component chooses which to show and in what order; it does not count or add.
 */
export function Dashboard({ overview }: { overview: OverviewResponse }): ReactNode {
  const [selected, setSelected] = useState<Kpi>("outputs");
  const { roster, trend, window } = overview;
  const against = beforeLabel(window);
  const per = UNIT_WORD[trend.unit];
  const when = inWindow(window);

  const tools = [...overview.usage_by_tool].sort((a, b) => b.headline_count - a.headline_count);
  const clients = [...overview.activity_by_client].sort((a, b) => b.outputs - a.outputs);
  const failing = [...overview.usage_by_tool].sort((a, b) => b.errors - a.errors);

  const cards: { id: Kpi; label: string; value: number; foot: ReactNode; meaning: string }[] = [
    {
      id: "active",
      label: "Active people",
      meaning: DEFINITIONS.active,
      value: roster.active_count,
      foot: (
        <>
          <ChangePill value={roster.active_count_change} better="up" against={against} />
          {versusLabel(window)}
        </>
      ),
    },
    {
      id: "outputs",
      label: "Outputs",
      meaning: DEFINITIONS.outputs,
      value: trend.outputs,
      foot: (
        <>
          <ChangePill value={trend.outputs_change} better="up" against={against} />
          {versusLabel(window)}
        </>
      ),
    },
    {
      id: "errors",
      label: "Errors",
      meaning: DEFINITIONS.errors,
      value: trend.errors,
      foot: (
        <>
          <ChangePill value={trend.errors_change} better="down" against={against} />
          {versusLabel(window)}
        </>
      ),
    },
    {
      id: "missing",
      label: "Never showed up",
      meaning: DEFINITIONS.missing,
      value: roster.never_showed_up_count,
      foot: <>of {formatCount(roster.invited_count)} invited</>,
    },
  ];

  return (
    <>
      <AskStrip asOf={overview.as_of} toolsBelow={selected === "outputs" || selected === "errors"} />

      {/* Toggle buttons, not tabs: each is pressed or not, and Tab moves between them. */}
      <div className="kpis" role="group" aria-label="Key numbers. Press one to see what is behind it.">
        {cards.map((card) => (
          // The info mark is a control of its own, so it sits beside the button, not inside it.
          <div key={card.id} className="kpi" data-selected={selected === card.id}>
            <button
              className="kpi-press"
              type="button"
              id={`kpi-${card.id}`}
              aria-pressed={selected === card.id}
              aria-controls="kpi-detail"
              onClick={() => setSelected(card.id)}
            >
              <span className="kpi-label">{card.label}</span>
              <span className="kpi-value">{formatCount(card.value)}</span>
              <span className="kpi-foot">{card.foot}</span>
              {/* For the eye: the group's label and the pressed state already say this. */}
              <span className="kpi-hint" aria-hidden="true">
                {tileHint(selected === card.id)}
              </span>
            </button>
            {/* A copy of the label that cannot be seen holds the mark's place beside the real one. */}
            <span className="kpi-mark">
              <span className="kpi-label" aria-hidden="true">
                {card.label}
              </span>
              <InfoTip about={card.label}>{card.meaning}</InfoTip>
            </span>
          </div>
        ))}
      </div>

      <section className="card detail" id="kpi-detail" aria-labelledby="kpi-detail-heading">
        {selected === "active" ? (
          <>
            <header className="card-head">
              <div>
                <h2 id="kpi-detail-heading">Active people</h2>
                <p>
                  People who logged in, per {per}, {when}.
                </p>
              </div>
              <span className="pill">{formatCount(roster.active_count)} in the whole window</span>
            </header>
            <BarChart
              points={trend.buckets.map((bucket) => ({ label: bucket.label, value: bucket.active_people }))}
              unit={trend.unit}
              summary={`Active people per ${per}`}
            />
            <h3 className="sub rule">Behind the number: everyone invited, by logins</h3>
            <PeopleTable people={overview.activity_by_person} wentQuiet={roster.went_quiet} sortBy="logins" />
          </>
        ) : null}

        {selected === "outputs" ? (
          <>
            <header className="card-head">
              <div>
                <h2>
                  <span id="kpi-detail-heading">Outputs</span>
                  <InfoTip about="Outputs">{DEFINITIONS.outputsChart}</InfoTip>
                </h2>
                <p>
                  Per {per}, {when}. An output is a tool doing its job once.
                </p>
              </div>
              <span className="pill">{formatCount(trend.outputs)} in total</span>
            </header>
            <BarChart
              points={trend.buckets.map((bucket) => ({ label: bucket.label, value: bucket.outputs }))}
              unit={trend.unit}
              summary={`Outputs per ${per}`}
            />
            <h3 className="sub rule">Behind the number</h3>
            <div className="pair">
              <table className="data" role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    <th role="columnheader" scope="col">
                      Tool
                    </th>
                    <th role="columnheader" scope="col">
                      Per {per}
                    </th>
                    <th role="columnheader" scope="col" className="num">
                      Outputs
                    </th>
                    <th role="columnheader" scope="col" className="num">
                      Change
                    </th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {tools.map((tool) => (
                    <ToolRow key={tool.tool_id} name={tool.tool_name} note={tool.headline_event.replaceAll("_", " ")} window={window}>
                      <td role="cell" data-label={`Per ${per}`}>
                        <Sparkline
                          values={trend.buckets.map((bucket) => bucket.outputs_by_tool[tool.tool_id] ?? 0)}
                          label={`${tool.tool_name}, per ${per}`}
                        />
                      </td>
                      <td role="cell" className="num strong" data-label="Outputs">
                        {formatCount(tool.headline_count)}
                      </td>
                      <td role="cell" className="num" data-label="Change">
                        <ChangePill value={tool.headline_count_change} better="up" against={against} />
                      </td>
                    </ToolRow>
                  ))}
                </tbody>
              </table>
              <table className="data" role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    <th role="columnheader" scope="col">
                      Client
                    </th>
                    <th role="columnheader" scope="col" className="num">
                      Outputs
                    </th>
                    <th role="columnheader" scope="col" className="num">
                      Change
                    </th>
                    <th role="columnheader" scope="col" className="num">
                      Active
                    </th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {clients.map((client) => (
                    <tr role="row" key={client.client_id}>
                      <th role="rowheader" scope="row">
                        <span className="cell-name">{client.client_name}</span>
                      </th>
                      <td role="cell" className="num strong" data-label="Outputs">
                        {formatCount(client.outputs)}
                      </td>
                      <td role="cell" className="num" data-label="Change">
                        <ChangePill value={client.outputs_change} better="up" against={against} />
                      </td>
                      <td role="cell" className="num" data-label="Active">
                        {formatCount(client.active_people)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}

        {selected === "errors" ? (
          <>
            <header className="card-head">
              <div>
                <h2 id="kpi-detail-heading">Errors</h2>
                <p>
                  Per {per}, {when}, across every tool. The Reliability tab shows where they came from.
                </p>
              </div>
              <span className="pill">{formatCount(trend.errors)} in total</span>
            </header>
            <BarChart
              points={trend.buckets.map((bucket) => ({ label: bucket.label, value: bucket.errors }))}
              unit={trend.unit}
              tone="bad"
              summary={`Errors per ${per}`}
            />
            <h3 className="sub rule">Behind the number</h3>
            <table className="data" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th role="columnheader" scope="col">
                    Tool
                  </th>
                  <th role="columnheader" scope="col" className="num">
                    Errors
                  </th>
                  <th role="columnheader" scope="col" className="num">
                    Change
                  </th>
                  <th role="columnheader" scope="col" className="num">
                    Outputs
                  </th>
                  <th role="columnheader" scope="col" className="num">
                    Active
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {failing.map((tool) => (
                  <ToolRow key={tool.tool_id} name={tool.tool_name} window={window}>
                    <td role="cell" className="num strong" data-label="Errors">
                      {formatCount(tool.errors)}
                    </td>
                    <td role="cell" className="num" data-label="Change">
                      <ChangePill value={tool.errors_change} better="down" against={against} />
                    </td>
                    <td role="cell" className="num" data-label="Outputs">
                      {formatCount(tool.headline_count)}
                    </td>
                    <td role="cell" className="num" data-label="Active">
                      {formatCount(tool.active_people)}
                    </td>
                  </ToolRow>
                ))}
              </tbody>
            </table>
          </>
        ) : null}

        {selected === "missing" ? (
          <>
            <header className="card-head">
              <div>
                <h2 id="kpi-detail-heading">Not showing up</h2>
                <p>The people a usage chart cannot show, because they left no trace {when}.</p>
              </div>
              <span className="pill">{formatCount(roster.invited_count)} invited</span>
            </header>
            <div className="pair rolls">
              <Roll title="Invited, never logged in" people={roster.never_showed_up} none="Everyone invited has logged in." />
              <Roll title="Went quiet" people={roster.went_quiet} none="Nobody has gone quiet." />
            </div>
          </>
        ) : null}
      </section>

      {/* With "Active people" chosen, the same table is already open above. */}
      {selected === "active" ? null : (
      <section className="card" aria-labelledby="everyone-heading">
        <header className="card-head">
          <div>
            <h2 id="everyone-heading">
              Everyone <span className="pill">{formatCount(roster.invited_count)} people</span>
            </h2>
            <p>Each person invited, whether or not they have logged in.</p>
          </div>
        </header>
        <PeopleTable people={overview.activity_by_person} wentQuiet={roster.went_quiet} sortBy="outputs" />
      </section>
      )}
    </>
  );
}
