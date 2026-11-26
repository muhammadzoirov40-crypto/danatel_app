with open('frontend/src/pages/MyOrders.tsx', 'r') as f:
    lines = f.readlines()

# Process lines and remove IDs-related content
new_lines = []
skip_until = None

for i, line in enumerate(lines):
    # Skip the ids state declaration (around line 98)
    if i >= 95 and i <= 102 and 'const [ids, setIds]' in line:
        # Skip until after the filter state
        continue
    
    # Skip loadIds function (around line 117-127)
    if 'const loadIds' in line:
        # Skip until the closing paren of the function
        while i < len(lines) and '});' not in lines[i]:
            i += 1
        if i < len(lines):
            i += 1  # skip the closing );
        continue
    
    # Skip updateGameId and deleteGameId functions
    if 'const updateGameId' in line or 'const deleteGameId' in line:
        # Skip until the next major section
        while i < len(lines) and not (lines[i].startswith('  const') or lines[i].startswith('  return') or lines[i].startswith('export default')):
            i += 1
        if i < len(lines):
            i += 1  # skip the next line
        continue
    
    # Remove the idsErr error box line
    if '{idsErr && <ErrorBox msg={idsErr} retry={() => void loadIds()} />}' in line:
        # Replace with just the ordersErr line
        new_lines.append('  {ordersErr && <ErrorBox msg={ordersErr} retry={() => void loadOrders()} />}\n')
        continue
    
    # Remove the right pane from TwoPaneLayout
    # Look for the right= pane and replace with nothing
    if 'right=' in line and '<PaneShell' in lines[i+1] if i+1 < len(lines) else False:
        # Skip this line and the following PaneShell lines until we reach the closing
        skip_until = 'right pane done'
        continue
    
    # Remove IdsSkeleton function references
    if 'IdsSkeleton' in line:
        # Find the function and skip it
        while i < len(lines) and 'function IdsSkeleton' not in lines[i]:
            i += 1
        if i < len(lines):
            # Skip the function body
            indent = len(lines[i]) - len(lines[i].lstrip())
            while i < len(lines) and (len(lines[i]) - len(lines[i].lstrip()) >= indent or 'function IdsSkeleton' in lines[i]):
                i += 1
        continue
    
    # Remove GameIdCard references
    if 'GameIdCard' in line:
        # Replace with empty or OrderCard
        # Actually, we just need to remove the GameIdCard rendering
        # The OrderCard is already there
        # Let's just skip lines containing GameIdCard
        if 'onNicknameChange' in line or 'onDelete' in line or 'item={g}' in line:
            continue
    
    # Remove the tabIdsMine reference in rightLabel
    if 'rightLabel={t("tabIdsMine")}' in line:
        # Remove this line and adjust the TwoPaneLayout
        # We'll just skip setting rightLabel
        continue
    
    new_lines.append(line)

with open('frontend/src/pages/MyOrders.tsx', 'w') as f:
    f.writelines(new_lines)

print("Done")
