/**
 * BudgetArk - Add Connection Wizard
 * File: src/components/AddConnectionModal.tsx
 *
 * Multi-step modal for connecting a bank with the user's OWN credentials:
 *   provider -> simplefinToken -> mapAccounts -> done
 *   provider -> tellerSetup -> tellerEnroll -> mapAccounts -> done
 *
 * Layout follows AddBudgetEntryModal's sheet (scrollable body, pinned button
 * row); errors render inline under the active field, never as Alerts. On the
 * mapping step each account card starts collapsed to a one-line summary
 * (tap to edit), except a lone account.
 *
 * Deliberately NOT a React Native Modal. The wizard only ever opens on top
 * of the (still visible) Connections manager, which is itself a Modal, and
 * presenting a second native dialog/view controller over it is the one
 * configuration in this app that repeatedly froze the whole app on the
 * wizard's Done screen: the ✅ step rendered inside that stacked dialog
 * and then nothing responded - Done did nothing, force-close required
 * (four Android reports). No JS runs after that screen paints (no timers,
 * effects or provider refresh are scheduled by the done step), so the
 * wedge is native, in the stacked dialog. Three rounds of re-sequencing
 * the post-Done JS work never touched that, so the wizard now renders as
 * an absolutely-positioned overlay INSIDE the manager's own tree - same
 * fix as the onboarding walkthrough - with a plain JS slide animation.
 * Its buttons live in the manager's own dialog (whose touches demonstrably
 * work), there is no second native presentation left, and `onDismissed`
 * fires from the animation's completion on both platforms. The hardware
 * back button reaches the manager's onRequestClose, which
 * ConnectionsSection routes to this wizard while it is showing.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useAnimatedValue,
  useWindowDimensions,
} from "react-native";
import { useValueChanged } from "../hooks/useValueChanged";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import {
  AssetAccount,
  AssetAccountCategory,
  BankProvider,
  Debt,
} from "../types";
import { useTheme } from "../theme/ThemeProvider";
import type { ThemeColors } from "../theme/themes";
import ProviderSetupGuideModal from "./ProviderSetupGuideModal";
import SheetKeyboardAvoider from "./SheetKeyboardAvoider";
import {
  addTellerEnrollment,
  createSimplefinConnection,
  createTellerConnection,
  discoverSimplefinAccounts,
  finalizeAccountLinks,
  MAPPABLE_ASSET_CATEGORIES,
  type AccountSelection,
} from "../services/connections/connectionsService";
import {
  looksLikeCreditCard,
  suggestAssetCategory,
} from "../services/connections/assetCategoryHint";
import { linkableDebts } from "../services/connections/debtBalances";
import { getLinksForConnection } from "../storage/externalAccountLinksStorage";
import { getDebts } from "../storage/debtStorage";
import { usePeople } from "../people/PeopleProvider";
import type { NormalizedAccount } from "../services/connections/types";
import { addAssetAccount } from "../storage/assetAccountStorage";
import { generateUUID } from "../utils/uuid";
import { formatBankBalance } from "../utils/money";
import { openDocumentPicker } from "../utils/importData";
import { File as ExpoFile } from "expo-file-system";
import TellerConnectModal, {
  type TellerEnvironment,
} from "./TellerConnectModal";

type WizardStep =
  | "provider"
  | "simplefinToken"
  | "tellerSetup"
  | "tellerEnroll"
  | "mapAccounts"
  | "done";

const TELLER_ENVIRONMENTS: TellerEnvironment[] = [
  "development",
  "production",
  "sandbox",
];

/** Every Bridge category is a balance target - see MAPPABLE_ASSET_CATEGORIES. */
const MAPPABLE_CATEGORIES = MAPPABLE_ASSET_CATEGORIES;

interface DraftSelection {
  account: NormalizedAccount;
  importTransactions: boolean;
  assetAccountId: string | null;
  /**
   * Credit card on the Debts tab this account IS (its balance lands there).
   * Exclusive with assetAccountId - one balance destination per account.
   */
  debtId: string | null;
  /** "Whose card is this" - imported expenses suggest this person. */
  personId: string | null;
}

interface AddConnectionModalProps {
  visible: boolean;
  onClose: () => void;
  /** Called after a connection is fully set up (links saved). */
  onComplete: (connectionId: string) => void;
  /**
   * Fires once the sheet's slide-out animation has finished and the wizard
   * has unmounted its content (both platforms). The post-setup sync is
   * kicked from here so its provider-wide refresh lands on a settled
   * manager rather than mid-animation.
   */
  onDismissed?: () => void;
  assetAccounts: AssetAccount[];
  /**
   * "Add another bank" mode: skip provider choice and Teller setup, and open
   * Teller Connect directly for this existing connection. Only its brand-new
   * accounts are offered for mapping, so existing mappings are untouched.
   */
  addBank?: {
    connectionId: string;
    applicationId: string;
    environment: TellerEnvironment;
  };
  /**
   * "Finish setup" mode for a saved SimpleFIN connection whose token was
   * claimed but whose first account fetch failed: skip the token step and
   * re-list accounts from the stored access URL (no new token needed).
   */
  resumeSimplefin?: { connectionId: string };
  /**
   * "Check for new accounts" mode for a working SimpleFIN connection:
   * re-list accounts from the stored access URL and offer only the ones
   * without a link yet, so accounts added to the bridge after setup can
   * start importing. Existing mappings are untouched.
   */
  rediscoverSimplefin?: { connectionId: string };
}

const AddConnectionModal: React.FC<AddConnectionModalProps> = ({
  visible,
  onClose,
  onComplete,
  onDismissed,
  assetAccounts,
  addBank,
  resumeSimplefin,
  rediscoverSimplefin,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  /* ── Presentation (in-tree overlay, see the file header) ── */

  // `rendered` keeps the content mounted through the slide-out so the
  // last step doesn't vanish on the Done tap; it flips false from the
  // animation's completion, which is also where onDismissed fires.
  const [rendered, setRendered] = useState(visible);
  if (useValueChanged(visible) && visible && !rendered) setRendered(true);
  // useAnimatedValue instead of useRef(new Animated.Value()).current so no
  // ref is read during render (react-hooks/refs), matching the other sheets.
  const progress = useAnimatedValue(visible ? 1 : 0);
  const onDismissedRef = useRef(onDismissed);
  useEffect(() => {
    onDismissedRef.current = onDismissed;
  }, [onDismissed]);
  /** True while a slide-out is in flight and its onDismissed still owed. */
  const dismissPending = useRef(false);

  useEffect(() => {
    if (!visible && !rendered) return; // nothing showing, nothing to hide
    dismissPending.current = !visible;
    const animation = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? 280 : 220,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (visible || !finished) return;
      dismissPending.current = false;
      setRendered(false);
      onDismissedRef.current?.();
    });
    return () => animation.stop();
  }, [visible, rendered, progress]);

  // Unmounting mid-slide-out (tab switch right after Done) must still hand
  // the queued post-setup work back, or the first sync never runs.
  useEffect(
    () => () => {
      if (dismissPending.current) {
        dismissPending.current = false;
        onDismissedRef.current?.();
      }
    },
    [],
  );

  const sheetTranslateY = useMemo(
    () =>
      progress.interpolate({
        inputRange: [0, 1],
        outputRange: [windowHeight, 0],
      }),
    [progress, windowHeight],
  );

  const [step, setStep] = useState<WizardStep>("provider");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** When set, the full setup + privacy guide is shown for this provider. */
  const [guideProvider, setGuideProvider] = useState<BankProvider | null>(null);

  const [setupToken, setSetupToken] = useState("");

  const [tellerAppId, setTellerAppId] = useState("");
  const [tellerEnvironment, setTellerEnvironment] =
    useState<TellerEnvironment>("development");
  const [tellerCertPem, setTellerCertPem] = useState("");
  const [tellerKeyPem, setTellerKeyPem] = useState("");
  const [showTellerConnect, setShowTellerConnect] = useState(false);

  const [connectionId, setConnectionId] = useState<string | null>(null);
  const [selections, setSelections] = useState<DraftSelection[]>([]);
  const [localAccounts, setLocalAccounts] = useState<AssetAccount[]>(assetAccounts);
  /** Live debts of every type (cards and loans), for the "Cards & loans on Debts" picker. */
  const [linkDebts, setLinkDebts] = useState<Debt[]>([]);
  /** Live people, for the per-account "whose card is this" picker. */
  const { people } = usePeople();

  /**
   * Map-step account cards the user opened (by externalAccountId). Cards
   * start collapsed to name, balance and a one-line summary of their
   * choices - all open, a many-account bridge was a wall of pills where a
   * scroll could land a tap on the wrong account. A lone account starts
   * open (nothing to scroll past).
   */
  const [expandedAccountIds, setExpandedAccountIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  // Inline "+ New account" mini-form state (one at a time, per provider account).
  const [newAccountFor, setNewAccountFor] = useState<string | null>(null);
  const [newAccountName, setNewAccountName] = useState("");
  const [newAccountCategory, setNewAccountCategory] =
    useState<AssetAccountCategory>("checking");

  // Every Bridge account can take the balance, 401k/brokerage included (the
  // synced balance shows as their Cash line) - see MAPPABLE_ASSET_CATEGORIES.
  const mappableAccounts = localAccounts;

  const reset = useCallback(() => {
    // Both modes reuse the SimpleFIN step against a saved connection.
    const savedSimplefin = resumeSimplefin ?? rediscoverSimplefin;
    setBusy(false);
    setError(null);
    setGuideProvider(null);
    setSetupToken("");
    setTellerCertPem("");
    setTellerKeyPem("");
    setShowTellerConnect(false);
    setSelections([]);
    setExpandedAccountIds(new Set());
    setNewAccountFor(null);
    setLocalAccounts(assetAccounts);
    if (addBank) {
      // Jump straight to Teller Connect for the existing connection.
      setConnectionId(addBank.connectionId);
      setTellerAppId(addBank.applicationId);
      setTellerEnvironment(addBank.environment);
      setStep("tellerEnroll");
    } else if (savedSimplefin) {
      // A set connectionId on the SimpleFIN step means "already claimed" -
      // the step renders its resume/rediscover variant (no token input).
      setConnectionId(savedSimplefin.connectionId);
      setTellerAppId("");
      setTellerEnvironment("development");
      setStep("simplefinToken");
    } else {
      setConnectionId(null);
      setTellerAppId("");
      setTellerEnvironment("development");
      setStep("provider");
    }
  }, [addBank, assetAccounts, resumeSimplefin, rediscoverSimplefin]);

  // No reset() when closing: the wizard re-initializes on the next open (see
  // the visibility effect below), and resetting while the close animation
  // runs swaps the visible content back to step 1 mid-slide.
  const handleClose = useCallback(() => {
    onClose();
  }, [onClose]);

  // The modal stays mounted between uses; re-initialize the flow each time it
  // opens so it starts fresh at the provider picker.
  const wasVisible = useRef(false);
  useEffect(() => {
    if (visible && !wasVisible.current) reset();
    wasVisible.current = visible;
  }, [visible, reset]);

  const enterMapStep = useCallback((id: string, accounts: NormalizedAccount[]) => {
    setConnectionId(id);
    setSelections(
      accounts.map((account) => ({
        account,
        importTransactions: true,
        assetAccountId: null,
        debtId: null,
        personId: null,
      })),
    );
    setExpandedAccountIds(
      new Set(accounts.length === 1 ? [accounts[0].externalAccountId] : []),
    );
    // A card or loan can only be picked once it exists on the Debts tab;
    // read them fresh each time (one added since the last open must show).
    // A failed read just leaves the group showing its "add it first" hint.
    void getDebts()
      .then((debts) => setLinkDebts(linkableDebts(debts)))
      .catch(() => setLinkDebts([]));
    setStep("mapAccounts");
  }, []);

  /* ── SimpleFIN ── */

  const submitSimplefinToken = useCallback(async () => {
    setBusy(true);
    setError(null);
    const result = await createSimplefinConnection(setupToken);
    setBusy(false);
    if (!result.ok) {
      // Token claimed but the first fetch failed: the connection was saved,
      // so flip this step into its resume variant (Load Accounts) instead of
      // letting the user burn another token.
      if (result.savedConnectionId) setConnectionId(result.savedConnectionId);
      setError(result.message);
      return;
    }
    enterMapStep(result.connectionId, result.accounts);
  }, [enterMapStep, setupToken]);

  /** Resume/rediscover path: the token is already claimed; list accounts from stored secrets. */
  const loadSavedSimplefinAccounts = useCallback(async () => {
    if (!connectionId) return;
    setBusy(true);
    setError(null);
    const result = await discoverSimplefinAccounts(connectionId);
    if (!result.ok) {
      setBusy(false);
      setError(result.message);
      return;
    }
    let accounts = result.accounts;
    if (rediscoverSimplefin) {
      // Checking for new accounts: only offer ones without a link yet, so
      // existing mappings are never reset (mirrors the Teller add-bank path).
      const existing = await getLinksForConnection(connectionId);
      const linkedIds = new Set(existing.map((l) => l.externalAccountId));
      accounts = accounts.filter((a) => !linkedIds.has(a.externalAccountId));
      if (accounts.length === 0) {
        setBusy(false);
        setStep("done");
        return;
      }
    }
    setBusy(false);
    enterMapStep(result.connectionId, accounts);
  }, [connectionId, enterMapStep, rediscoverSimplefin]);

  /* ── Teller ── */

  const pickTellerPem = useCallback(
    async (which: "cert" | "key") => {
      setError(null);
      try {
        const result = await openDocumentPicker({
          copyToCacheDirectory: true,
          // PEM files carry no reliable mime type across pickers - allow all.
          type: "*/*",
        });
        if (result.canceled) return;
        const uri = result.assets?.[0]?.uri;
        if (!uri) return;
        const text = await new ExpoFile(uri).text();
        if (which === "cert") setTellerCertPem(text);
        else setTellerKeyPem(text);
      } catch {
        setError(t("modals.connections.wizard.tellerSetup.readFileError"));
      }
    },
    [t],
  );

  const submitTellerSetup = useCallback(async () => {
    setBusy(true);
    setError(null);
    const result = await createTellerConnection({
      applicationId: tellerAppId,
      environment: tellerEnvironment,
      certificatePem: tellerCertPem,
      privateKeyPem: tellerKeyPem,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setConnectionId(result.connectionId);
    setStep("tellerEnroll");
  }, [tellerAppId, tellerEnvironment, tellerCertPem, tellerKeyPem]);

  const handleTellerEnrollment = useCallback(
    async (enrollment: { enrollmentId: string; accessToken: string }) => {
      setShowTellerConnect(false);
      if (!connectionId) return;
      setBusy(true);
      setError(null);
      const result = await addTellerEnrollment(
        connectionId,
        enrollment.enrollmentId,
        enrollment.accessToken,
      );
      if (!result.ok) {
        setBusy(false);
        setError(result.message);
        return;
      }
      let accounts = result.accounts;
      if (addBank) {
        // Adding a bank to an existing connection: only map accounts that
        // aren't already linked, so we never reset existing mappings (links
        // upsert by externalAccountId).
        const existing = await getLinksForConnection(connectionId);
        const linkedIds = new Set(existing.map((l) => l.externalAccountId));
        accounts = accounts.filter((a) => !linkedIds.has(a.externalAccountId));
        if (accounts.length === 0) {
          // The new bank's accounts are all already mapped - nothing to do.
          setBusy(false);
          setStep("done");
          return;
        }
      }
      setBusy(false);
      enterMapStep(result.connectionId, accounts);
    },
    [addBank, connectionId, enterMapStep],
  );

  /* ── Account mapping ── */

  const toggleAccountExpanded = useCallback((externalAccountId: string) => {
    setExpandedAccountIds((prev) => {
      const next = new Set(prev);
      if (next.has(externalAccountId)) next.delete(externalAccountId);
      else next.add(externalAccountId);
      return next;
    });
    // Collapsing a card also drops its half-filled "+ New account" form.
    setNewAccountFor((current) => (current === externalAccountId ? null : current));
  }, []);

  const toggleImport = useCallback((externalAccountId: string) => {
    setSelections((prev) =>
      prev.map((s) =>
        s.account.externalAccountId === externalAccountId
          ? { ...s, importTransactions: !s.importTransactions }
          : s,
      ),
    );
  }, []);

  const setPerson = useCallback(
    (externalAccountId: string, personId: string | null) => {
      setSelections((prev) =>
        prev.map((s) =>
          s.account.externalAccountId === externalAccountId
            ? { ...s, personId }
            : s,
        ),
      );
    },
    [],
  );

  const setMapping = useCallback(
    (externalAccountId: string, assetAccountId: string | null) => {
      setSelections((prev) =>
        prev.map((s) =>
          s.account.externalAccountId === externalAccountId
            ? { ...s, assetAccountId, debtId: null }
            : s,
        ),
      );
      setNewAccountFor(null);
    },
    [],
  );

  /** Card choice: replaces any Bridge target (one destination per account). */
  const setCardMapping = useCallback(
    (externalAccountId: string, debtId: string) => {
      setSelections((prev) =>
        prev.map((s) =>
          s.account.externalAccountId === externalAccountId
            ? { ...s, assetAccountId: null, debtId }
            : s,
        ),
      );
      setNewAccountFor(null);
    },
    [],
  );

  const createNewAssetAccount = useCallback(
    async (externalAccountId: string) => {
      const name = newAccountName.trim();
      if (!name) return;
      const now = new Date().toISOString();
      const selection = selections.find(
        (s) => s.account.externalAccountId === externalAccountId,
      );
      const account: AssetAccount = {
        id: generateUUID(),
        name: name.slice(0, 80),
        category: newAccountCategory,
        balance: Math.max(0, selection?.account.balance ?? 0),
        createdAt: now,
        updatedAt: now,
      };
      await addAssetAccount(account);
      setLocalAccounts((prev) => [...prev, account]);
      setMapping(externalAccountId, account.id);
      setNewAccountName("");
      setNewAccountCategory("checking");
    },
    [newAccountCategory, newAccountName, selections, setMapping],
  );

  const submitMapping = useCallback(async () => {
    if (!connectionId) return;
    setBusy(true);
    setError(null);
    try {
      const finalSelections: AccountSelection[] = selections.map((s) => ({
        account: s.account,
        assetAccountId: s.assetAccountId,
        importTransactions: s.importTransactions,
        personId: s.personId,
        debtId: s.debtId,
      }));
      await finalizeAccountLinks(connectionId, finalSelections);
      setStep("done");
    } catch {
      setError(t("modals.connections.wizard.map.saveError"));
    } finally {
      setBusy(false);
    }
  }, [connectionId, selections, t]);

  // Same no-reset rule as handleClose - and connectionId must survive the
  // press, so a repeat tap (e.g. while the close animation is still pending)
  // stays a valid onComplete instead of silently doing nothing.
  const finish = useCallback(() => {
    if (connectionId) onComplete(connectionId);
    else onClose();
  }, [connectionId, onComplete, onClose]);

  /* ── Rendering ── */

  const renderError = () =>
    error ? <Text style={styles.errorText}>{error}</Text> : null;

  const startProviderSetup = useCallback((provider: BankProvider) => {
    setGuideProvider(null);
    setError(null);
    setStep(provider === "simplefin" ? "simplefinToken" : "tellerSetup");
  }, []);

  const renderProviderStep = () => (
    <>
      <Text style={styles.title}>{t("modals.connections.wizard.provider.title")}</Text>
      <Text style={styles.subtitle}>{t("modals.connections.wizard.provider.subtitle")}</Text>
      <TouchableOpacity
        style={styles.providerCard}
        onPress={() => startProviderSetup("simplefin")}
      >
        <Text style={styles.providerTitle}>{t("modals.connections.wizard.provider.simplefinTitle")}</Text>
        <Text style={styles.providerDescription}>
          {t("modals.connections.wizard.provider.simplefinDescription")}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.guideLink}
        onPress={() => setGuideProvider("simplefin")}
      >
        <Text style={styles.guideLinkText}>{t("modals.connections.wizard.provider.simplefinGuide")}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.providerCard}
        onPress={() => startProviderSetup("teller")}
      >
        <Text style={styles.providerTitle}>{t("modals.connections.wizard.provider.tellerTitle")}</Text>
        <Text style={styles.providerDescription}>
          {t("modals.connections.wizard.provider.tellerDescription")}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.guideLink}
        onPress={() => setGuideProvider("teller")}
      >
        <Text style={styles.guideLinkText}>{t("modals.connections.wizard.provider.tellerGuide")}</Text>
      </TouchableOpacity>
    </>
  );

  const renderTellerSetupStep = () => (
    <>
      <Text style={styles.title}>{t("modals.connections.wizard.tellerSetup.title")}</Text>
      <Text style={styles.subtitle}>{t("modals.connections.wizard.tellerSetup.subtitle")}</Text>
      <View style={styles.instructionsCard}>
        <Text style={styles.instructionLine}>{t("modals.connections.wizard.tellerSetup.step1")}</Text>
        <Text style={styles.instructionLine}>{t("modals.connections.wizard.tellerSetup.step2")}</Text>
        <Text style={styles.instructionLine}>{t("modals.connections.wizard.tellerSetup.step3")}</Text>
      </View>
      <TouchableOpacity
        style={styles.guideLink}
        onPress={() => setGuideProvider("teller")}
      >
        <Text style={styles.guideLinkText}>{t("modals.connections.wizard.fullGuide")}</Text>
      </TouchableOpacity>
      <View style={styles.field}>
        <Text style={styles.label}>{t("modals.connections.wizard.tellerSetup.applicationId")}</Text>
        <TextInput
          style={styles.input}
          placeholder={t("modals.connections.wizard.tellerSetup.applicationIdPlaceholder")}
          placeholderTextColor={colors.textMuted}
          value={tellerAppId}
          onChangeText={setTellerAppId}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>{t("modals.connections.wizard.tellerSetup.environment")}</Text>
        <View style={styles.pillWrap}>
          {TELLER_ENVIRONMENTS.map((env) => (
            <TouchableOpacity
              key={env}
              style={[styles.pill, tellerEnvironment === env && styles.pillActive]}
              onPress={() => setTellerEnvironment(env)}
            >
              <Text
                style={[
                  styles.pillText,
                  tellerEnvironment === env && styles.pillTextActive,
                ]}
              >
                {env}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>{t("modals.connections.wizard.tellerSetup.clientCertificate")}</Text>
        <TouchableOpacity
          style={styles.pickerButton}
          onPress={() => void pickTellerPem("cert")}
        >
          <Text style={styles.pickerButtonText}>
            {tellerCertPem
              ? t("modals.connections.wizard.tellerSetup.certificateLoaded")
              : t("modals.connections.wizard.tellerSetup.importCertificate")}
          </Text>
        </TouchableOpacity>
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>{t("modals.connections.wizard.tellerSetup.privateKey")}</Text>
        <TouchableOpacity
          style={styles.pickerButton}
          onPress={() => void pickTellerPem("key")}
        >
          <Text style={styles.pickerButtonText}>
            {tellerKeyPem
              ? t("modals.connections.wizard.tellerSetup.keyLoaded")
              : t("modals.connections.wizard.tellerSetup.importKey")}
          </Text>
        </TouchableOpacity>
      </View>
      {renderError()}
      <Text style={styles.hint}>{t("modals.connections.wizard.tellerSetup.hint")}</Text>
    </>
  );

  const renderTellerEnrollStep = () => (
    <>
      <Text style={styles.title}>
        {addBank ? t("modals.connections.wizard.tellerEnroll.addBankTitle") : t("modals.connections.wizard.tellerEnroll.connectTitle")}
      </Text>
      <Text style={styles.subtitle}>
        {addBank
          ? t("modals.connections.wizard.tellerEnroll.addBankSubtitle")
          : t("modals.connections.wizard.tellerEnroll.connectSubtitle")}
      </Text>
      {renderError()}
      <TouchableOpacity
        style={styles.providerCard}
        onPress={() => {
          setError(null);
          setShowTellerConnect(true);
        }}
      >
        <Text style={styles.providerTitle}>{t("modals.connections.wizard.tellerEnroll.openTitle")}</Text>
        <Text style={styles.providerDescription}>
          {t("modals.connections.wizard.tellerEnroll.openDescription")}
        </Text>
      </TouchableOpacity>
    </>
  );

  const renderSimplefinStep = () => {
    // Rediscover variant: a working connection; re-list accounts and offer
    // only the unmapped ones. No token input - uses the stored access URL.
    if (rediscoverSimplefin && connectionId) {
      return (
        <>
          <Text style={styles.title}>{t("modals.connections.wizard.simplefin.rediscoverTitle")}</Text>
          <Text style={styles.subtitle}>{t("modals.connections.wizard.simplefin.rediscoverSubtitle")}</Text>
          {renderError()}
        </>
      );
    }
    // Resume variant: the token was already claimed and the connection saved;
    // only the account listing remains. No token input - retrying uses the
    // stored access URL.
    if (connectionId) {
      return (
        <>
          <Text style={styles.title}>{t("modals.connections.wizard.simplefin.resumeTitle")}</Text>
          <Text style={styles.subtitle}>{t("modals.connections.wizard.simplefin.resumeSubtitle")}</Text>
          <View style={styles.instructionsCard}>
            <Text style={styles.instructionLine}>{t("modals.connections.wizard.simplefin.resumeInstruction")}</Text>
          </View>
          {renderError()}
        </>
      );
    }
    return (
      <>
        <Text style={styles.title}>{t("modals.connections.wizard.simplefin.title")}</Text>
        <Text style={styles.subtitle}>{t("modals.connections.wizard.simplefin.subtitle")}</Text>
        <View style={styles.instructionsCard}>
          <Text style={styles.instructionLine}>{t("modals.connections.wizard.simplefin.step1")}</Text>
          <Text style={styles.instructionLine}>{t("modals.connections.wizard.simplefin.step2")}</Text>
          <Text style={styles.instructionLine}>{t("modals.connections.wizard.simplefin.step3")}</Text>
        </View>
        <TouchableOpacity
          style={styles.guideLink}
          onPress={() => setGuideProvider("simplefin")}
        >
          <Text style={styles.guideLinkText}>{t("modals.connections.wizard.fullGuide")}</Text>
        </TouchableOpacity>
        <View style={styles.field}>
          <Text style={styles.label}>{t("modals.connections.wizard.simplefin.setupToken")}</Text>
          <TextInput
            style={[styles.input, styles.tokenInput]}
            placeholder={t("modals.connections.wizard.simplefin.tokenPlaceholder")}
            placeholderTextColor={colors.textMuted}
            value={setupToken}
            onChangeText={setSetupToken}
            autoCapitalize="none"
            autoCorrect={false}
            multiline
          />
          {renderError()}
          <Text style={styles.hint}>{t("modals.connections.wizard.simplefin.tokenHint")}</Text>
        </View>
      </>
    );
  };

  const renderMapAccountsStep = () => (
    <>
      <Text style={styles.title}>{t("modals.connections.wizard.map.title")}</Text>
      <Text style={styles.subtitle}>{t("modals.connections.wizard.map.subtitle")}</Text>
      {selections.map((selection) => {
        const ext = selection.account;
        const expanded = expandedAccountIds.has(ext.externalAccountId);
        const target = selection.assetAccountId
          ? mappableAccounts.find((a) => a.id === selection.assetAccountId)
          : undefined;
        const linkedDebt = selection.debtId
          ? linkDebts.find((d) => d.id === selection.debtId)
          : undefined;
        // Same wording as the manager's account rows, so a collapsed card
        // still says what Save will do with it.
        const summary =
          (selection.importTransactions
            ? t("modals.connections.detail.importsOn")
            : t("modals.connections.detail.importsOff")) +
          (selection.assetAccountId
            ? t("modals.connections.detail.updatesAccount", {
                name: target?.name ?? t("modals.connections.detail.balanceFallback"),
              })
            : selection.debtId
              ? linkedDebt
                ? t("modals.connections.detail.balanceToCard", { card: linkedDebt.name })
                : t("modals.connections.detail.updatesDebtCard")
              : t("modals.connections.detail.balanceNotTracked"));
        return (
          <View key={ext.externalAccountId} style={styles.accountCard}>
            <TouchableOpacity
              style={styles.accountHeader}
              onPress={() => toggleAccountExpanded(ext.externalAccountId)}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              activeOpacity={0.7}
            >
              <View style={styles.accountHeaderText}>
                <Text style={styles.accountName}>{ext.name}</Text>
                <Text style={styles.hint}>{summary}</Text>
              </View>
              <Text style={styles.accountBalance}>
                {formatBankBalance(ext.balance, ext.currency)}
              </Text>
              <Text style={[styles.chevron, expanded && styles.chevronExpanded]}>›</Text>
            </TouchableOpacity>

            {/* Collapsed by default: the pickers below render only for a
                card the user opened (see expandedAccountIds). */}
            {expanded ? (
            <>
            <TouchableOpacity
              style={styles.checkboxRow}
              onPress={() => toggleImport(ext.externalAccountId)}
              activeOpacity={0.7}
            >
              <View
                style={[
                  styles.checkbox,
                  selection.importTransactions && styles.checkboxActive,
                ]}
              >
                {selection.importTransactions ? (
                  <Text style={styles.checkboxCheck}>✓</Text>
                ) : null}
              </View>
              <Text style={styles.checkboxLabel}>{t("modals.connections.mapping.importTransactions")}</Text>
            </TouchableOpacity>

            {people.length > 0 && selection.importTransactions ? (
              <>
                <Text style={styles.label}>{t("modals.connections.wizard.map.whoseCard")}</Text>
                <View style={styles.pillWrap}>
                  <TouchableOpacity
                    style={[
                      styles.pill,
                      selection.personId === null && styles.pillActive,
                    ]}
                    onPress={() => setPerson(ext.externalAccountId, null)}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        selection.personId === null && styles.pillTextActive,
                      ]}
                    >
                      {t("modals.connections.mapping.noOne")}
                    </Text>
                  </TouchableOpacity>
                  {people.map((person) => (
                    <TouchableOpacity
                      key={person.id}
                      style={[
                        styles.pill,
                        selection.personId === person.id && styles.pillActive,
                      ]}
                      onPress={() => setPerson(ext.externalAccountId, person.id)}
                    >
                      <Text
                        style={[
                          styles.pillText,
                          selection.personId === person.id &&
                            styles.pillTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {person.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.hint}>{t("modals.connections.wizard.map.personHint")}</Text>
              </>
            ) : null}

            <Text style={styles.label}>{t("modals.connections.wizard.map.balanceUpdates")}</Text>
            <View style={styles.pillWrap}>
              <TouchableOpacity
                style={[
                  styles.pill,
                  selection.assetAccountId === null &&
                    selection.debtId === null &&
                    styles.pillActive,
                ]}
                onPress={() => setMapping(ext.externalAccountId, null)}
              >
                <Text
                  style={[
                    styles.pillText,
                    selection.assetAccountId === null &&
                      selection.debtId === null &&
                      styles.pillTextActive,
                  ]}
                >
                  {t("modals.connections.mapping.none")}
                </Text>
              </TouchableOpacity>
              {mappableAccounts.map((asset) => (
                <TouchableOpacity
                  key={asset.id}
                  style={[
                    styles.pill,
                    selection.assetAccountId === asset.id && styles.pillActive,
                  ]}
                  onPress={() => setMapping(ext.externalAccountId, asset.id)}
                >
                  <Text
                    style={[
                      styles.pillText,
                      selection.assetAccountId === asset.id && styles.pillTextActive,
                    ]}
                  >
                    {asset.name}
                  </Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                style={styles.pill}
                onPress={() => {
                  setNewAccountFor(
                    newAccountFor === ext.externalAccountId
                      ? null
                      : ext.externalAccountId,
                  );
                  setNewAccountName(ext.name.slice(0, 80));
                  // Default the category from the bank's name ("401(k)",
                  // "High Yield Savings") - the old always-Checking default
                  // is how synced accounts ended up miscategorized.
                  setNewAccountCategory(suggestAssetCategory(ext.name));
                }}
              >
                <Text style={styles.pillText}>{t("modals.connections.mapping.newAccount")}</Text>
              </TouchableOpacity>
            </View>

            {newAccountFor === ext.externalAccountId ? (
              <View style={styles.newAccountForm}>
                <TextInput
                  style={styles.input}
                  placeholder={t("modals.connections.mapping.accountNamePlaceholder")}
                  placeholderTextColor={colors.textMuted}
                  value={newAccountName}
                  onChangeText={setNewAccountName}
                  maxLength={80}
                />
                <View style={styles.pillWrap}>
                  {MAPPABLE_CATEGORIES.map((category) => (
                    <TouchableOpacity
                      key={category}
                      style={[
                        styles.pill,
                        newAccountCategory === category && styles.pillActive,
                      ]}
                      onPress={() => setNewAccountCategory(category)}
                    >
                      <Text
                        style={[
                          styles.pillText,
                          newAccountCategory === category && styles.pillTextActive,
                        ]}
                      >
                        {t(`bridge.screen.accounts.categories.${category}`)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TouchableOpacity
                  style={[
                    styles.smallButton,
                    !newAccountName.trim() && styles.buttonDisabled,
                  ]}
                  disabled={!newAccountName.trim()}
                  onPress={() => void createNewAssetAccount(ext.externalAccountId)}
                >
                  <Text style={styles.smallButtonText}>{t("modals.connections.mapping.createAndMap")}</Text>
                </TouchableOpacity>
                {newAccountCategory === "savings" ? (
                  <Text style={styles.hint}>{t("modals.connections.mapping.savingsHint")}</Text>
                ) : null}
                {newAccountCategory === "retirement" ||
                newAccountCategory === "investment" ? (
                  <Text style={styles.hint}>{t("modals.connections.mapping.investmentHint")}</Text>
                ) : null}
              </View>
            ) : null}

            <Text style={[styles.label, styles.labelCaps]}>
              {t("modals.connections.mapping.cardsOnDebts")}
            </Text>
            {linkDebts.length > 0 ? (
              <View style={styles.pillWrap}>
                {linkDebts.map((debt) => (
                  <TouchableOpacity
                    key={debt.id}
                    style={[
                      styles.pill,
                      selection.debtId === debt.id && styles.pillActive,
                    ]}
                    onPress={() => setCardMapping(ext.externalAccountId, debt.id)}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        selection.debtId === debt.id && styles.pillTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {debt.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <Text style={styles.hint}>{t("modals.connections.mapping.noCardsHint")}</Text>
            )}
            </>
            ) : null}
            {/* Outside the collapsible part on purpose: the "this looks like
                a card" nudge must show on a closed card too. */}
            {selection.debtId === null &&
            looksLikeCreditCard(ext.name, ext.balance) ? (
              <Text style={styles.hint}>
                {ext.balance < 0
                  ? t("modals.connections.wizard.map.cardHintNegative")
                  : t("modals.connections.wizard.map.cardHintName")}
              </Text>
            ) : null}
          </View>
        );
      })}
      {renderError()}
    </>
  );

  const renderDoneStep = () => {
    const importing = selections.filter((s) => s.importTransactions).length;
    // Rediscover/add-bank runs that found nothing new end here with zero
    // selections - say so instead of claiming a connection happened.
    if ((addBank || rediscoverSimplefin) && selections.length === 0) {
      return (
        <>
          <Text style={styles.title}>{t("modals.connections.wizard.done.allSetTitle")}</Text>
          <Text style={styles.subtitle}>
            {rediscoverSimplefin
              ? t("modals.connections.wizard.done.rediscoverNothing")
              : t("modals.connections.wizard.done.addBankNothing")}
          </Text>
        </>
      );
    }
    return (
      <>
        <Text style={styles.title}>{t("modals.connections.wizard.done.connectedTitle")}</Text>
        <Text style={styles.subtitle}>
          {t("modals.connections.wizard.done.summary", { count: importing })}
        </Text>
      </>
    );
  };

  const primaryAction: {
    label: string;
    onPress: () => void;
    disabled?: boolean;
    hidden?: boolean;
  } = (() => {
    switch (step) {
      case "provider":
        return { label: t("common.next"), onPress: () => {}, hidden: true };
      case "simplefinToken":
        return connectionId
          ? {
              label: rediscoverSimplefin
                ? busy
                  ? t("modals.connections.wizard.actions.checking")
                  : t("modals.connections.wizard.actions.checkNewAccounts")
                : busy
                  ? t("modals.connections.wizard.actions.loadingAccounts")
                  : t("modals.connections.wizard.actions.loadAccounts"),
              onPress: () => void loadSavedSimplefinAccounts(),
              disabled: busy,
            }
          : {
              label: busy ? t("modals.connections.wizard.actions.connecting") : t("modals.connections.wizard.actions.connect"),
              onPress: () => void submitSimplefinToken(),
              disabled: busy || !setupToken.trim(),
            };
      case "tellerSetup":
        return {
          label: busy ? t("modals.connections.wizard.actions.saving") : t("common.continue"),
          onPress: () => void submitTellerSetup(),
          disabled:
            busy || !tellerAppId.trim() || !tellerCertPem || !tellerKeyPem,
        };
      case "tellerEnroll":
        return {
          label: busy ? t("modals.connections.wizard.actions.loadingAccounts") : t("modals.connections.wizard.actions.openTellerConnect"),
          onPress: () => setShowTellerConnect(true),
          disabled: busy,
        };
      case "mapAccounts":
        return {
          label: busy ? t("modals.connections.wizard.actions.saving") : t("common.save"),
          onPress: () => void submitMapping(),
          disabled: busy,
        };
      case "done":
        return { label: t("common.done"), onPress: finish };
    }
  })();

  if (!rendered) return null;

  return (
    <View style={styles.host}>
      <Animated.View style={[styles.backdrop, { opacity: progress }]} />
      <Animated.View
        style={[
          styles.slide,
          { transform: [{ translateY: sheetTranslateY }] },
        ]}
      >
        <SheetKeyboardAvoider style={styles.overlay}>
          <View style={styles.modalSheet}>
            <ScrollView
              style={styles.scrollArea}
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
            >
              {step === "provider" && renderProviderStep()}
              {step === "simplefinToken" && renderSimplefinStep()}
              {step === "tellerSetup" && renderTellerSetupStep()}
              {step === "tellerEnroll" && renderTellerEnrollStep()}
              {step === "mapAccounts" && renderMapAccountsStep()}
              {step === "done" && renderDoneStep()}
            </ScrollView>
  
            <View
              style={[
                styles.buttonRow,
                Platform.OS === "android" && insets.bottom > 0
                  ? { paddingBottom: insets.bottom + 12 }
                  : null,
              ]}
            >
              {step !== "done" ? (
                <TouchableOpacity style={styles.cancelButton} onPress={handleClose}>
                  <Text style={styles.cancelText}>{t("common.cancel")}</Text>
                </TouchableOpacity>
              ) : null}
              {!primaryAction.hidden ? (
                <TouchableOpacity
                  style={[
                    styles.primaryButton,
                    primaryAction.disabled && styles.buttonDisabled,
                  ]}
                  onPress={primaryAction.onPress}
                  disabled={primaryAction.disabled}
                >
                  <Text style={styles.primaryButtonText}>{primaryAction.label}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </SheetKeyboardAvoider>
      </Animated.View>

      {/* Real Modals, but nested as children of the manager's Modal - the
          supported configuration - not presented beside it. */}
      <TellerConnectModal
        visible={showTellerConnect}
        applicationId={tellerAppId.trim()}
        environment={tellerEnvironment}
        onClose={() => setShowTellerConnect(false)}
        onSuccess={(enrollment) => void handleTellerEnrollment(enrollment)}
        onFailure={(message) => {
          setShowTellerConnect(false);
          setError(message);
        }}
      />

      <ProviderSetupGuideModal
        visible={guideProvider !== null}
        provider={guideProvider ?? "simplefin"}
        onClose={() => setGuideProvider(null)}
        onStartSetup={startProviderSetup}
      />
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    // Covers the manager and swallows its touches while the wizard is up
    // (a plain View's default pointerEvents), like a modal backdrop would.
    host: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 10,
      elevation: 10,
    },
    backdrop: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: colors.overlayStrong,
    },
    slide: { flex: 1 },
    overlay: {
      flex: 1,
      justifyContent: "flex-end",
    },
    modalSheet: {
      flex: 1,
      marginTop: Platform.OS === "ios" ? 44 : 32,
      backgroundColor: colors.card,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderBottomWidth: 0,
      overflow: "hidden",
    },
    scrollArea: { flex: 1 },
    scrollContent: {
      padding: 24,
      gap: 14,
      paddingBottom: 56,
    },
    title: {
      fontSize: 22,
      fontWeight: "700",
      color: colors.text,
      marginBottom: 4,
    },
    subtitle: {
      fontSize: 14,
      color: colors.textDim,
      marginBottom: 8,
      lineHeight: 20,
    },
    field: { gap: 8 },
    label: {
      fontSize: 11,
      color: colors.textDim,
      fontWeight: "600",
      letterSpacing: 0.5,
    },
    /** For labels whose shared copy is mixed case (mapping.cardsOnDebts). */
    labelCaps: {
      textTransform: "uppercase",
    },
    input: {
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      paddingHorizontal: 14,
      paddingVertical: 12,
      color: colors.text,
      fontSize: 15,
    },
    tokenInput: {
      minHeight: 76,
      textAlignVertical: "top",
    },
    hint: {
      color: colors.textMuted,
      fontSize: 12,
      lineHeight: 17,
    },
    errorText: {
      color: colors.danger,
      fontSize: 13,
      lineHeight: 18,
    },
    providerCard: {
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 14,
      padding: 16,
      gap: 6,
    },
    guideLink: {
      alignSelf: "flex-start",
      paddingVertical: 4,
      marginTop: -4,
    },
    guideLinkText: {
      color: colors.accent,
      fontSize: 13,
      fontWeight: "600",
    },
    providerTitle: {
      color: colors.text,
      fontSize: 16,
      fontWeight: "700",
    },
    providerDescription: {
      color: colors.textDim,
      fontSize: 13,
      lineHeight: 18,
    },
    instructionsCard: {
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 12,
      padding: 14,
      gap: 6,
    },
    instructionLine: {
      color: colors.textDim,
      fontSize: 13,
      lineHeight: 19,
    },
    accountCard: {
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 14,
      padding: 14,
      gap: 10,
    },
    accountHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 8,
    },
    /** Name over the choices summary; takes the row's free width. */
    accountHeaderText: {
      flex: 1,
      gap: 2,
    },
    accountName: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "600",
    },
    chevron: {
      color: colors.textMuted,
      fontSize: 22,
    },
    /** An open account card: the same chevron, pointing down. */
    chevronExpanded: {
      transform: [{ rotate: "90deg" }],
    },
    accountBalance: {
      color: colors.textDim,
      fontSize: 14,
      fontWeight: "600",
    },
    checkboxRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    checkbox: {
      width: 22,
      height: 22,
      borderRadius: 6,
      borderWidth: 2,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      alignItems: "center",
      justifyContent: "center",
    },
    checkboxActive: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    checkboxCheck: {
      color: colors.accentButtonText,
      fontSize: 13,
      fontWeight: "700",
      lineHeight: 16,
    },
    checkboxLabel: {
      color: colors.text,
      fontSize: 14,
    },
    pillWrap: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    pill: {
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    pillActive: {
      borderColor: colors.accent,
      backgroundColor: `${colors.accent}20`,
    },
    pillText: {
      color: colors.textDim,
      fontSize: 12,
      fontWeight: "500",
    },
    pillTextActive: {
      color: colors.accent,
      fontWeight: "700",
    },
    newAccountForm: {
      gap: 10,
      paddingTop: 4,
    },
    pickerButton: {
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      paddingHorizontal: 14,
      paddingVertical: 12,
      alignItems: "center",
    },
    pickerButtonText: {
      color: colors.textDim,
      fontSize: 14,
      fontWeight: "600",
    },
    smallButton: {
      alignSelf: "flex-start",
      backgroundColor: colors.accent,
      borderRadius: 10,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    smallButtonText: {
      color: colors.accentButtonText,
      fontSize: 13,
      fontWeight: "700",
    },
    buttonRow: {
      flexDirection: "row",
      gap: 12,
      paddingHorizontal: 24,
      paddingTop: 12,
      paddingBottom: Platform.OS === "ios" ? 32 : 20,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
    },
    cancelButton: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      alignItems: "center",
    },
    cancelText: {
      color: colors.textDim,
      fontSize: 15,
      fontWeight: "600",
    },
    primaryButton: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: 12,
      backgroundColor: colors.accent,
      alignItems: "center",
    },
    buttonDisabled: {
      opacity: 0.4,
    },
    primaryButtonText: {
      color: colors.accentButtonText,
      fontSize: 15,
      fontWeight: "700",
    },
  });

export default React.memo(AddConnectionModal);
