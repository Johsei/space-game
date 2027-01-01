// Account, jobs and supplies (AP-36b, AP-90, E-077), on board and on pages. All numbers come from the core.
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { SortieStation } from "@/core/sortie";
import { type BusinessView, JobHindrance, type JobOffer, type JobView, type SupplyOffer, type TaskView, type TradeWare } from "@/core/trade";
import { BANK_NAME, CLIENT_NAME, entryWords, JOB_HINDRANCE, jobText, jobTitle, signed, taskNext, taskTime, WARE } from "@/flight/trade";
import { STATION_NAME } from "@/flight/words";
import { credits, duration, num, shortTime } from "@/format";
import { colors, space, typeface } from "@/theme";

import { frame, LOOKS } from "./frame";
import { Icon } from "./icon";
import { TouchButton } from "./touch-controls";

/** Bank, balance, and what has come in and gone out. */
export function AccountView({ business: b }: { business: BusinessView }) {
  const now = new Date();
  return (
    <View style={styles.list}>
      <View style={styles.bank}>
        <Text style={styles.small}>{BANK_NAME[b.bank]}</Text>
        <Text style={styles.balance} testID="account-balance">{credits(b.balance)}</Text>
      </View>
      <Text style={styles.heading}>Umsätze</Text>
      <View testID="account-entries">
        {b.entries.map((e, i) => {
          const [title, place] = entryWords(e);
          return (
            <View key={`${e.atUnixS}-${i}`} style={styles.entry}>
              <View style={styles.words}>
                <Text style={styles.text}>{title}</Text>
                <Text style={styles.small}>{shortTime(new Date(1000 * e.atUnixS), now)}{place !== undefined && ` · ${place}`}</Text>
              </View>
              <Text style={[styles.amount, e.amount > 0 && styles.plus]}>{signed(e.amount)}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function Line({ job: j, notes, warn, testID, children }: { job: JobView; notes: string[]; warn?: boolean; testID: string; children?: ReactNode }) {
  const more = jobText(j);
  return (
    <View style={styles.job} testID={testID}>
      <View style={styles.top}>
        <Text style={[styles.name, styles.words]}>{jobTitle(j)}</Text>
        <Text style={styles.pay}>{credits(j.pay)}</Text>
      </View>
      <View style={styles.below}>
        <View style={styles.words}>
          {notes.map((n, i) => <Text key={n} style={[styles.small, warn && i === notes.length - 1 && styles.warn]}>{n}</Text>)}
          {more !== undefined && <Text style={styles.small}>{more}</Text>}
        </View>
        {children}
      </View>
    </View>
  );
}

/** The jobs one has. */
export function Tasks({ business: b, onGo, onDrop }: {
  business: BusinessView;
  /** Heads for where a job goes next. */
  onGo?: (t: TaskView) => void;
  onDrop?: (id: number) => void;
}) {
  if (b.tasks.length === 0) return <Text style={styles.text} testID="no-tasks">Du hast gerade keinen Auftrag.</Text>;
  return (
    <View style={styles.list} testID="tasks">
      {b.tasks.map((t) => (
        <Line key={t.job.id} job={t.job} testID={`task-${t.job.id}`} notes={[taskNext(t), taskTime(t)]} warn={t.leftS <= 0}>
          {(onGo || onDrop) && (
            <View style={styles.row}>
              {onDrop && <TouchButton label="Zurückgeben" testID={`drop-${t.job.id}`} height={36} onTap={() => onDrop(t.job.id)} />}
              {onGo && <TouchButton label="Ziel" testID={`task-go-${t.job.id}`} height={36} onTap={() => onGo(t)} />}
            </View>
          )}
        </Line>
      ))}
    </View>
  );
}

/** What there is on board and how much fits. */
export const roomWords = (b: BusinessView): string =>
  `An Bord: ${num(b.tonnes)} von ${num(b.mostTonnes)} t Fracht, ${num(b.people)} von ${num(b.mostPeople)} Passagieren`;

/** What a station has to offer. */
export function JobBoard({ station, offers, onTake }: { station: SortieStation; offers: readonly JobOffer[]; onTake?: (id: number) => void }) {
  return (
    <View style={styles.list} testID="job-board">
      <Text style={styles.heading}>Angebote an {STATION_NAME[station]}</Text>
      {offers.filter((o) => o.hindrance !== JobHindrance.Taken).map(({ job: j, leftS, hindrance }) => (
        <Line key={j.id} job={j} testID={`job-${j.id}`}
          notes={[`${CLIENT_NAME[j.client]} · ${duration(j.timeS)} Zeit`, `Angebot noch ${duration(leftS)}`]}>
          {onTake && hindrance === undefined ? <TouchButton label="Annehmen" testID={`take-${j.id}`} height={40} main onTap={() => onTake(j.id)} />
            : hindrance !== undefined && <Text style={[styles.small, styles.no]} testID={`job-no-${j.id}`}>{JOB_HINDRANCE[hindrance]}</Text>}
        </Line>
      ))}
    </View>
  );
}

/** What the station sells for the ship. */
export function Supplies({ balance, offers, onBuy }: { balance: number; offers: readonly SupplyOffer[]; onBuy: (w: TradeWare) => void }) {
  return (
    <View style={styles.list} testID="supplies">
      {offers.map(({ ware, level, price }) => {
        const { name, icon } = WARE[ware];
        const full = price <= 0;
        return (
          <View key={ware} style={styles.ware}>
            <Icon name={icon} size={22} color={colors.text} />
            <View style={styles.words}>
              <Text style={styles.text}>{name} <Text style={styles.small}>{num(100 * level)} %</Text></Text>
              <View style={styles.bar}><View style={[styles.fill, { width: `${100 * level}%` }]} /></View>
            </View>
            {full ? <Text style={[styles.small, styles.no]}>voll</Text>
              : <TouchButton label={credits(price)} testID={`buy-${ware}`} height={40} main={price <= balance} onTap={() => onBuy(ware)} />}
          </View>
        );
      })}
      {offers.some((o) => o.price > balance) && (
        <Text style={styles.small}>Reicht das Geld nicht, bekommst du so viel, wie es reicht. Ein Viertel Tank und Hülle gibt dir jede Station auch ohne Geld.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.s },
  row: { flexDirection: "row", gap: 6 },
  bank: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space.m },
  balance: { color: colors.good, fontFamily: typeface, fontSize: 24, fontWeight: "700", fontVariant: ["tabular-nums"] },
  heading: { color: colors.muted, fontFamily: typeface, fontSize: 13, fontWeight: "700", marginTop: space.s },
  entry: { flexDirection: "row", alignItems: "center", gap: space.m, paddingVertical: 7, borderBottomWidth: 1, borderColor: "rgba(150, 170, 220, 0.16)" },
  words: { flex: 1, gap: 1 },
  text: { color: colors.text, fontSize: 15, lineHeight: 20 },
  name: { color: colors.text, fontFamily: typeface, fontSize: 15, fontWeight: "700", lineHeight: 20 },
  small: { color: "#aab3cc", fontSize: 13, lineHeight: 18, fontVariant: ["tabular-nums"] },
  warn: { color: colors.warn },
  no: { textAlign: "right", color: colors.muted },
  amount: { color: colors.text, fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] },
  plus: { color: colors.good },
  job: { gap: 2, paddingVertical: space.s, paddingHorizontal: space.m, ...frame(LOOKS.glass) },
  top: { flexDirection: "row", alignItems: "baseline", gap: space.m },
  below: { flexDirection: "row", alignItems: "flex-end", gap: space.s },
  pay: { color: colors.good, fontFamily: typeface, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
  ware: { flexDirection: "row", alignItems: "center", gap: space.m, minHeight: 44 },
  bar: { height: 4, borderRadius: 2, backgroundColor: "rgba(150, 170, 220, 0.24)", marginTop: 3 },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.accent },
});
