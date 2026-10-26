import sqlite3
import os

db_path = os.path.join('backend', 'database.sqlite')
conn = sqlite3.connect(db_path)
cursor = conn.cursor()

# Ensure name_pt column exists
cursor.execute("PRAGMA table_info(translations)")
cols = [col[1] for col in cursor.fetchall()]
if 'name_pt' not in cols:
    cursor.execute("ALTER TABLE translations ADD COLUMN name_pt TEXT")
    print("Added column name_pt to translations table.")

TECHNIQUE_TRANSLATIONS = {
    "F1001": "Burlar 3DS (3DS Bypass)",
    "F1002": "Abuso de API Pública",
    "F1002.001": "Abuso de API Pública: Abuso de API Móvel",
    "F1002.002": "Abuso de API Pública: Abuso de API Web",
    "F1003": "Abuso de Verificação por SMS",
    "F1004": "Acesso com Cookie de Sessão Roubado",
    "F1005": "Manipulação de Conta",
    "F1005.001": "Manipulação de Conta: Vinculação de Contas",
    "F1005.002": "Manipulação de Conta: Adicionar Usuário Autorizado",
    "F1005.003": "Manipulação de Conta: Adicionar Favorecido / Beneficiário",
    "F1005.004": "Manipulação de Conta: Alteração de Dados da Conta",
    "F1005.005": "Manipulação de Conta: Alterar Configurações de Notificação",
    "F1005.006": "Manipulação de Conta: Alteração de Dados de Pagamento",
    "F1005.007": "Manipulação de Conta: Habilitar Recursos da Conta",
    "F1005.008": "Manipulação de Conta: Atualizar Dispositivo de Chamadas",
    "F1006": "Invasão de Conta (Account Takeover)",
    "F1006.001": "Invasão de Conta: Chave de API Exposta",
    "F1006.002": "Invasão de Conta: Credencial de Login Exposta",
    "F1006.003": "Invasão de Conta: Redefinição de Senha",
    "F1007": "Adversário no Navegador (Adversary-in-the-Browser)",
    "F1007.001": "Adversário no Navegador: Injeção de DLL",
    "F1007.002": "Adversário no Navegador: Extensão Maliciosa de Navegador",
    "F1007.003": "Adversário no Navegador: Injeção de JavaScript Malicioso",
    "F1008": "Manipulação de Caixa Eletrônico (ATM)",
    "F1008.001": "Manipulação de Caixa Eletrônico: Hardware de ATM",
    "F1008.002": "Manipulação de Caixa Eletrônico: Software de ATM",
    "F1009": "Depósito Bancário",
    "F1009.001": "Depósito Bancário: Depósito em Caixa Eletrônico",
    "F1009.002": "Depósito Bancário: Depósito via Celular (Mobile)",
    "F1009.003": "Depósito Bancário: Depósito Noturno",
    "F1009.004": "Depósito Bancário: Depósito de Teste",
    "F1010": "Compra de Ordem de Pagamento",
    "F1011": "Captura de Trilha de Cartão (Card Dump)",
    "F1012": "Teste de Cartão (Card Testing)",
    "F1013": "Alteração de Dados da Folha de Pagamento",
    "F1014": "Fraude com Cheques",
    "F1015": "Movimentação Excessiva / Fraude de Contas (Churning)",
    "F1016": "Comprometimento de Gateway de Pagamento",
    "F1017": "Conversão em Instrumentos Monetários Físicos",
    "F1017.001": "Conversão em Instrumentos Monetários Físicos: Dinheiro em Espécie",
    "F1017.002": "Conversão em Instrumentos Monetários Físicos: Cheque Administrativo",
    "F1017.003": "Conversão em Instrumentos Monetários Físicos: Ordem de Pagamento",
    "F1018": "Conversão para Criptomoeda",
    "F1019": "Clonagem e Falsificação de Cartão",
    "F1020": "Criação de Materiais Falsos",
    "F1020.001": "Criação de Materiais Falsos: Documentos Falsificados",
    "F1020.002": "Criação de Materiais Falsos: Site Falso",
    "F1021": "Criação de Conta de Estabelecimento Comercial Fraudulenta",
    "F1022": "Exclusão de E-mails Relevantes",
    "F1023": "Falsificação de Impressão Digital do Dispositivo (Device Spoofing)",
    "F1024": "Disputa de Transação Legítima (Autofraude / Chargeback Fraud)",
    "F1025": "Transferência Eletrônica de Fundos (EFT)",
    "F1025.001": "Transferência Eletrônica: Transferência P2P",
    "F1025.002": "Transferência Eletrônica: Rede Regional de Pagamentos",
    "F1025.003": "Transferência Eletrônica: Transferência Bancária (TED/Wire)",
    "F1026": "Exploração de Plataformas de Apostas",
    "F1027": "Falsificação de Documentos Empresariais",
    "F1028": "Compras Fraudulentas",
    "F1029": "Coleta de Informações de Clientes",
    "F1030": "Falsificação de Geolocalização",
    "F1031": "Falsificação de Identidade do Titular da Conta",
    "F1032": "Falsificação de Identidade de Funcionário ou Autoridade",
    "F1033": "Abuso de Acesso Privilegiado Interno (Insider)",
    "F1034": "Mapeamento de URA (Resposta de Voz Interativa)",
    "F1035": "Furto de Correspondência",
    "F1036": "Cadastro de Novo Fornecedor Fraudulento",
    "F1037": "Pagamento por Aproximação (NFC)",
    "F1038": "Geração e Enumeração de PAN/CVV",
    "F1039": "Manipulação de PaReq (3DS)",
    "F1040": "Falsificação de Número de Telefone (Caller ID Spoofing)",
    "F1040.001": "Falsificação de Número: Telefone do Cliente",
    "F1040.002": "Falsificação de Número: Telefone Institucional",
    "F1041": "Espionagem Visual de Senha / PIN (Shoulder Surfing)",
    "F1042": "Reativação de Conta",
    "F1043": "Estorno e Reversão de Transação",
    "F1044": "Agendamento de Transferência",
    "F1045": "Fracionamento de Valores (Structuring / Smurfing)",
    "F1046": "Teste de Limites de Transação",
    "F1047": "Transferência de Fundos",
    "F1048": "Uso de Cartões Virtuais",
    "T1070": "Remoção de Indicadores e Evidências",
    "T1110": "Ataque de Força Bruta",
    "T1110.001": "Força Bruta: Tentativa de Senhas (Password Guessing)",
    "T1110.002": "Força Bruta: Quebra de Senha (Password Cracking)",
    "T1110.003": "Força Bruta: Pulverização de Senhas (Password Spraying)",
    "T1110.004": "Força Bruta: Preenchimento de Credenciais (Credential Stuffing)",
    "T1111": "Interceptação de Autenticação Multifator (MFA)",
    "T1113": "Captura de Tela",
    "T1185": "Sequestro de Sessão do Navegador",
    "T1189": "Comprometimento Drive-by",
    "T1195": "Comprometimento da Cadeia de Suprimentos",
    "T1219": "Ferramentas de Acesso Remoto (RAT)",
    "T1451": "Troca de Chip / Golpe do SIM Swap",
    "T1453": "Abuso de Recursos de Acessibilidade",
    "T1531": "Remoção de Acesso à Conta",
    "T1539": "Roubo de Cookies de Sessão Web",
    "T1550": "Uso de Material Alternativo de Autenticação",
    "T1550.001": "Uso de Material Alternativo: Token de Acesso de Aplicação",
    "T1555": "Credenciais em Cofres de Senhas",
    "T1555.003": "Credenciais em Cofres: Navegadores Web",
    "T1555.005": "Credenciais em Cofres: Gerenciadores de Senha",
    "T1557": "Adversário no Meio (Adversary-in-the-Middle)",
    "T1583": "Aquisição de Infraestrutura",
    "T1583.001": "Aquisição de Infraestrutura: Domínios",
    "T1583.003": "Aquisição de Infraestrutura: VPN ou Servidor",
    "T1583.008": "Aquisição de Infraestrutura: Publicidade Maliciosa (Malvertising)",
    "T1585": "Criação de Contas",
    "T1586": "Comprometimento de Contas",
    "T1586.001": "Comprometimento de Contas: Redes Sociais",
    "T1586.002": "Comprometimento de Contas: Contas de E-mail",
    "T1586.003": "Comprometimento de Contas: Contas em Nuvem",
    "T1586.004": "Comprometimento de Contas: Contas Corporativas",
    "T1593": "Busca em Sites e Domínios Abertos (OSINT)",
    "T1593.001": "Busca em Sites Abertos: Redes Sociais",
    "T1593.002": "Busca em Sites Abertos: Motores de Busca",
    "T1598": "Phishing para Coleta de Informações",
    "T1608": "Preparação de Capacidades",
    "T1608.006": "Preparação de Capacidades: Envenenamento de SEO",
    "T1621": "Geração Massiva de Solicitações de MFA (Fadiga de MFA)",
    "T1650": "Aquisição de Acesso",
    "T1660": "Phishing",
    "T1667": "Bombardeio de E-mails (Email Bombing)",
    "T1672": "Falsificação de E-mail (Email Spoofing)"
}

updated = 0
for tech_id, name_pt in TECHNIQUE_TRANSLATIONS.items():
    cursor.execute("""
        INSERT INTO translations (technique_id, name_pt, description_pt)
        VALUES (?, ?, '')
        ON CONFLICT(technique_id) DO UPDATE SET name_pt = excluded.name_pt
    """, (tech_id, name_pt))
    updated += 1

conn.commit()
print(f"Sucesso! {updated} nomes de técnicas foram inseridos/atualizados na tabela translations.")

# Verification
cursor.execute("SELECT count(*) FROM translations WHERE name_pt IS NOT NULL AND name_pt != ''")
count = cursor.fetchone()[0]
print(f"Total de técnicas com nome traduzido no banco: {count}")

conn.close()
