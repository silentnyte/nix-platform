import os
import sys
import re

# Repo structure mapping
repo_map = {
    "quadlet-stacks": {
        "dir": "/persist/storage/nix-platform/nix-quadlet-stacks/quadlet-stacks",
        "ns": "hmStacks",
        "var": "stack",
        "config_file": "systems/<host>/stacks-vops.nix",
        "common_options": {"enable", "imageVersion", "port", "adminUser", "grafanaDashboards", "openobserveDashboards"},
        "has_oidc": True
    },
    "hm-modules": {
        "dir": "/persist/storage/nix-platform/hm-modules/modules",
        "ns": "hmModules",
        "var": "name",
        "config_file": "systems/<host>/home-<user>.nix",
        "common_options": {"enable"},
        "has_oidc": False
    },
    "nix-system-modules": {
        "dir": "/persist/storage/nix-platform/nix-system-modules/modules",
        "ns": "nsModules",
        "var": "name",
        "config_file": "systems/<host>/configuration.nix",
        "common_options": {"enable"},
        "has_oidc": False
    }
}

# Alias mapping
alias_map = {
    "stacks": "quadlet-stacks",
    "hm": "hm-modules",
    "ns": "nix-system-modules"
}

fallbacks = {
    "wireguard": "https://www.wireguard.com/",
    "test": "https://github.com/SEIAROTg/quadlet-nix"
}

def to_snake_case(name):
    return re.sub(r'(?<!^)(?=[A-Z])', '_', name).lower()

def clean_type(t):
    t_clean = t.replace("\n", " ")
    t_clean = re.sub(r'\s+', ' ', t_clean)
    
    if "submodule" in t_clean:
        if "listOf" in t_clean:
            return "listOf submodule"
        elif "attrsOf" in t_clean:
            return "attrsOf submodule"
        else:
            return "submodule"
            
    t_clean = t_clean.replace("|", "\\|")
    return t_clean

def get_example_val(name, info, item):
    opt_type = info['type']
    default_val = info['default']
    
    if opt_type == 'path':
        snake = to_snake_case(name)
        return f'config.sops.secrets."{item}/{snake}".path'
        
    if "imageVersion" in name or "Version" in name:
        return '"alpine3.23"'
        
    if default_val not in ("None", "null", ""):
        if (default_val.startswith('"') and default_val.endswith('"')) or \
           (default_val.startswith("'") and default_val.endswith("'")) or \
           default_val in ("true", "false") or \
           default_val.isdigit():
            return default_val
            
    if opt_type == 'boolean' or opt_type == 'bool':
        return "true"
    elif 'enum' in opt_type:
        enum_match = re.search(r'\[([^\]]+)\]', opt_type)
        if enum_match:
            vals = [v.strip().strip('"').strip("'") for v in enum_match.group(1).split()]
            return f'"{vals[0]}"' if vals else '"value"'
        return '"value"'
    elif 'listOf' in opt_type or 'list' in opt_type:
        return "[ ]"
    elif 'attrs' in opt_type or opt_type in ('unknown', 'yaml settings'):
        return "{\n    # settings\n  }"
    elif 'int' in opt_type or 'port' in opt_type:
        return "25" if 'int' in opt_type else "8080"
    else:
        return '"value"'

def find_matching_bracket(s, start_idx, open_char='{', close_char='}'):
    depth = 0
    in_str = False
    str_char = None
    i = start_idx
    n = len(s)
    while i < n:
        c = s[i]
        if not in_str:
            if c == '"':
                in_str = True
                str_char = '"'
            elif s[i:i+2] == "''":
                in_str = True
                str_char = "''"
                i += 1
            elif c == '#':
                nl = s.find('\n', i)
                if nl == -1:
                    break
                i = nl
            elif c == open_char:
                depth += 1
            elif c == close_char:
                depth -= 1
                if depth == 0:
                    return i
        else:
            if str_char == '"':
                if c == '\\':
                    i += 1
                elif c == '"':
                    in_str = False
            elif str_char == "''":
                if s[i:i+2] == "''":
                    in_str = False
                    i += 1
        i += 1
    return -1

def format_example_value(name, info, item, indent_level=1):
    opt_type = info.get('type', '')
    sub_options = info.get('sub_options', {})
    
    if sub_options:
        indent = "  " * indent_level
        inner_indent = "  " * (indent_level + 1)
        sub_indent = "  " * (indent_level + 2)
        
        if "listOf" in opt_type:
            lines = ["[\n" + inner_indent + "{\n"]
            for sub_name, sub_info in sorted(sub_options.items()):
                sub_val = format_example_value(sub_name, sub_info, item, indent_level + 2)
                if "\n" in sub_val:
                    sub_val = sub_val.replace("\n", "\n" + sub_indent)
                lines.append(f"{sub_indent}{sub_name} = {sub_val};\n")
            lines.append(inner_indent + "}\n" + indent + "]")
            return "".join(lines)
            
        elif "attrsOf" in opt_type:
            lines = ["{\n" + inner_indent + '"entry-name" = {\n']
            for sub_name, sub_info in sorted(sub_options.items()):
                sub_val = format_example_value(sub_name, sub_info, item, indent_level + 2)
                if "\n" in sub_val:
                    sub_val = sub_val.replace("\n", "\n" + sub_indent)
                lines.append(f"{sub_indent}{sub_name} = {sub_val};\n")
            lines.append(inner_indent + "};\n" + indent + "}")
            return "".join(lines)
            
        else:
            lines = ["{\n"]
            for sub_name, sub_info in sorted(sub_options.items()):
                sub_val = format_example_value(sub_name, sub_info, item, indent_level + 1)
                if "\n" in sub_val:
                    sub_val = sub_val.replace("\n", "\n" + inner_indent)
                lines.append(f"{inner_indent}{sub_name} = {sub_val};\n")
            lines.append(indent + "}")
            return "".join(lines)
            
    return get_example_val(name, info, item)

def format_table_rows(options_data, display_name, item, prefix="", depth=0):
    rows = []
    for opt_name, opt_info in sorted(options_data.items()):
        desc_clean = opt_info['description'].replace("\n", " ")
        desc_clean = re.sub(r'\s+', ' ', desc_clean).strip()
        desc_clean = desc_clean.replace("${stackMetadata.displayName}", display_name)
        desc_clean = desc_clean.replace("${stack}", item)
        desc_clean = desc_clean.replace("|", "\\|")
        desc_clean = desc_clean.replace("''", "'")
        
        default_clean = opt_info['default'].replace("\n", " ")
        default_clean = re.sub(r'\s+', ' ', default_clean).strip()
        default_clean = default_clean.replace("|", "\\|").replace("`", "\\`")
        cleaned_t = clean_type(opt_info['type'])
        
        if depth == 0:
            opt_display = f"`{opt_name}`"
            full_path = opt_name
        else:
            opt_display = f"`{prefix}.{opt_name}`"
            full_path = f"{prefix}.{opt_name}"
            
        rows.append(f"| {opt_display} | `{cleaned_t}` | `{default_clean}` | {desc_clean} |\n")
        
        sub_opts = opt_info.get("sub_options", {})
        if sub_opts:
            if "listOf" in opt_info['type'] or "attrsOf" in opt_info['type']:
                next_prefix = f"{full_path}.*"
            else:
                next_prefix = full_path
            rows.extend(format_table_rows(sub_opts, display_name, item, prefix=next_prefix, depth=depth + 1))
            
    return rows

def extract_header_comments(content):
    lines = content.split("\n")
    comment_lines = []
    for line in lines:
        if line.strip().startswith("#"):
            comment_lines.append(line.strip())
        elif line.strip() == "":
            if comment_lines:
                comment_lines.append("")
        else:
            break
            
    while comment_lines and comment_lines[-1] == "":
        comment_lines.pop()
        
    doc_url = None
    additional_lines = []
    
    for line in comment_lines:
        if not line:
            additional_lines.append("")
            continue
            
        m = re.match(r"#\s*Stack docs:\s*<([^>]+)>", line, re.IGNORECASE)
        if m:
            doc_url = m.group(1)
        else:
            stripped = re.sub(r"^#\s?", "", line)
            additional_lines.append(stripped)
            
    cleaned_additional = []
    prev_empty = False
    for line in additional_lines:
        if line.strip() == "":
            if not prev_empty:
                cleaned_additional.append("")
                prev_empty = True
        else:
            cleaned_additional.append(line)
            prev_empty = False
            
    while cleaned_additional and cleaned_additional[0].strip() == "":
        cleaned_additional.pop(0)
    while cleaned_additional and cleaned_additional[-1].strip() == "":
        cleaned_additional.pop()
        
    additional_text = "\n".join(cleaned_additional).strip() if cleaned_additional else None
    return doc_url, additional_text

def parse_options_block(block, common_options=None):
    if common_options is None:
        common_options = set()
        
    options_data = {}
    matches = list(re.finditer(r"([a-zA-Z0-9_-]+)\s*=\s*(mkOption\s*\{|mkEnableOption\b)", block))
    current_pos = 0
    
    for m in matches:
        if m.start() < current_pos:
            continue
            
        opt_name = m.group(1)
        kind = m.group(2)
        
        if "mkEnableOption" in kind:
            semi = block.find(';', m.end())
            current_pos = semi + 1 if semi != -1 else m.end()
            
            if opt_name in common_options:
                continue
                
            desc_text = "Enable option"
            enable_call = block[m.start():semi if semi != -1 else m.end()]
            str_match = re.search(r'["\']([^"\']+)["\']', enable_call)
            if str_match:
                desc_text = f"Enable {str_match.group(1)}"
                
            options_data[opt_name] = {
                "type": "boolean",
                "default": "false",
                "description": desc_text,
                "sub_options": {}
            }
        else: # mkOption
            brace = block.find('{', m.start())
            if brace == -1:
                current_pos = m.end()
                continue
                
            end_brace = find_matching_bracket(block, brace, '{', '}')
            if end_brace == -1:
                current_pos = m.end()
                continue
                
            current_pos = end_brace + 1
            
            if opt_name in common_options:
                continue
                
            opt_block = block[brace + 1 : end_brace]
            
            sub_opts = {}
            masked_block = opt_block
            sub_match = re.search(r"\boptions\s*=\s*\{", opt_block)
            if sub_match:
                sub_brace = sub_match.end() - 1
                sub_end = find_matching_bracket(opt_block, sub_brace, '{', '}')
                if sub_end != -1:
                    sub_content = opt_block[sub_brace + 1 : sub_end]
                    sub_opts = parse_options_block(sub_content, common_options=set())
                    masked_block = opt_block[:sub_match.start()] + (" " * (sub_end + 1 - sub_match.start())) + opt_block[sub_end + 1:]
                    
            type_match = re.search(r"\btype\s*=\s*(.+?);", masked_block, re.DOTALL)
            if type_match:
                raw_type = type_match.group(1).strip()
                if "submodule" in raw_type:
                    if "listOf" in raw_type:
                        opt_type = "listOf submodule"
                    elif "attrsOf" in raw_type:
                        opt_type = "attrsOf submodule"
                    else:
                        opt_type = "submodule"
                else:
                    opt_type = raw_type.replace("types.", "").replace("lib.types.", "")
            elif "inherit" in masked_block and "type" in masked_block:
                opt_type = "yaml settings"
            else:
                opt_type = "unknown"
                
            default_match = re.search(r"\bdefault\s*=\s*([^;]+);", masked_block)
            opt_default = default_match.group(1).strip() if default_match else "None"
            
            desc_match_multi = re.search(r"description\s*=\s*''(.*?)''\s*;", masked_block, re.DOTALL)
            desc_match_single = re.search(r'description\s*=\s*"(.*?)"\s*;', masked_block, re.DOTALL)
            
            if desc_match_multi:
                opt_desc = desc_match_multi.group(1).strip()
            elif desc_match_single:
                opt_desc = desc_match_single.group(1).strip()
            else:
                opt_desc = ""
                
            if opt_desc:
                opt_desc = opt_desc.replace("\n", " ").strip()
                opt_desc = re.sub(r'\s+', ' ', opt_desc)
                
            options_data[opt_name] = {
                "type": opt_type,
                "default": opt_default,
                "description": opt_desc,
                "sub_options": sub_opts
            }
            
    return options_data

def parse_options(content, repo_info, item):
    ns = repo_info["ns"]
    var = repo_info["var"]
    
    start_pos = content.find(f"options.{ns}.${{{var}}} =")
    if start_pos == -1:
        start_pos = content.find(f"options.{ns}.{item} =")
        
    if start_pos == -1:
        return {}
    
    eq_pos = content.find("=", start_pos)
    if eq_pos == -1:
        return {}
        
    brace_pos = content.find("{", eq_pos)
    if brace_pos == -1:
        return {}
    
    end_brace = find_matching_bracket(content, brace_pos, '{', '}')
    if end_brace == -1:
        return {}
        
    block = content[brace_pos + 1 : end_brace]
    return parse_options_block(block, common_options=repo_info.get("common_options", set()))

def main():
    if len(sys.argv) < 2:
        print("Usage: generate_readmes.py <repo_type> [module_name ...]")
        print("Supported repo types: quadlet-stacks (stacks), hm-modules (hm), nix-system-modules (ns)")
        sys.exit(1)
        
    repo_arg = sys.argv[1].lower()
    repo_key = alias_map.get(repo_arg, repo_arg)
    
    if repo_key not in repo_map:
        print(f"Error: Unsupported repository type '{sys.argv[1]}'.")
        print("Supported repo types: quadlet-stacks (stacks), hm-modules (hm), nix-system-modules (ns)")
        sys.exit(1)
        
    repo_info = repo_map[repo_key]
    target_dir = repo_info["dir"]
    
    if not os.path.exists(target_dir):
        print(f"Error: Target directory '{target_dir}' does not exist.")
        sys.exit(1)
        
    target_modules = set()
    for arg in sys.argv[2:]:
        for m in arg.split(","):
            m = m.strip()
            if m:
                target_modules.add(m)
    
    for item in sorted(os.listdir(target_dir)):
        if target_modules and item not in target_modules:
            continue
            
        item_path = os.path.join(target_dir, item)
        if not os.path.isdir(item_path) or item in ("template", "default.nix"):
            continue
            
        default_nix_path = os.path.join(item_path, "default.nix")
        if not os.path.exists(default_nix_path):
            continue
            
        with open(default_nix_path, "r") as f:
            content = f.read()
            
        # Metadata parsing
        metadata = {}
        meta_match = re.search(r"(?:stackMetadata|stackMeta)\s*=\s*\{([^}]+)\}", content)
        if meta_match:
            meta_block = meta_match.group(1)
            for key in ["displayName", "group", "description"]:
                val_match = re.search(fr'{key}\s*=\s*"([^"]+)"', meta_block)
                if val_match:
                    metadata[key] = val_match.group(1)
                    
        term = "stack" if repo_key == "quadlet-stacks" else "module"
        term_cap = term.capitalize()

        display_name = metadata.get("displayName", item)
        description = metadata.get("description", f"Deploys and configures the {display_name} {term}.")
        
        # Docs and additional instructions comments
        doc_url, additional_text = extract_header_comments(content)
        if not doc_url:
            doc_url = fallbacks.get(item)
            
        opts_data = parse_options(content, repo_info, item)
        has_oidc = repo_info["has_oidc"] and os.path.exists(os.path.join(item_path, "oidc.nix"))
        
        # Extract default port if applicable
        port_match = re.search(r"port\s*=\s*mkOption\s*\{[^}]+default\s*=\s*\"([^\"]+)\";", content)
        default_port = port_match.group(1) if port_match else None
        
        # Snippet generation
        ns = repo_info["ns"]
        snippet = f"{ns}.{item} = {{\n"
        snippet += "  enable = true;\n"
        
        if repo_key == "quadlet-stacks":
            snippet += "  imageVersion = \"x.y.z\"; # Replace with desired version tag\n"
            if default_port:
                snippet += f'  port = "{default_port}";\n'
                
        for opt_name, opt_info in sorted(opts_data.items()):
            val = format_example_value(opt_name, opt_info, item, indent_level=1)
            if "\n" in val and not (val.startswith("[") or val.startswith("{")):
                val_indented = val.replace("\n", "\n  ")
                snippet += f"  {opt_name} = {val_indented};\n"
            else:
                snippet += f"  {opt_name} = {val};\n"
                
        if has_oidc:
            snippet += "  oidc = {\n"
            snippet += "    enable = true;\n"
            snippet += f'    clientSecret = config.sops.secrets."{item}/oidc_client_secret".path;\n'
            snippet += f'    clientSecretHash = config.sops.secrets."{item}/oidc_client_secret_hash".path;\n'
            snippet += "  };\n"
            
        snippet += "};"
        
        # Generate Markdown
        md = f"# {display_name} {term_cap}\n\n"
        md += f"{description}\n\n"
        
        if doc_url:
            md += f"**Official Documentation & Config Instructions**: <{doc_url}>\n\n"
            
        if additional_text:
            md += "## Additional Instructions & Links\n\n"
            md += f"{additional_text}\n\n"
            
        md += "## Overview\n\n"
        md += f"This {term} is configured using `{ns}.{item}` in your host's configurations.\n"
        if repo_key == "quadlet-stacks":
            md += f"For common configurations (directories, proxy, dashboard integration), see the [template stack README](../template/README.md).\n\n"
        else:
            md += "\n"
            
        md += f"## Example Hub-Side Configuration (`{repo_info['config_file']}`)\n\n"
        md += f"Add the following code snippet to your machine's configuration to enable and configure the {term}:\n\n"
        md += "```nix\n"
        md += f"{snippet}\n"
        md += "```\n\n"
        
        if opts_data:
            md += "## Configuration Options\n\n"
            if repo_key == "quadlet-stacks":
                md += f"The following options are specific to this {term} (in addition to the common options defined in the template):\n\n"
            md += "| Option | Type | Default | Description |\n"
            md += "| :--- | :--- | :--- | :--- |\n"
            table_rows = format_table_rows(opts_data, display_name, item)
            md += "".join(table_rows)
            md += "\n"
            
        if has_oidc:
            md += "## OIDC SSO Integration\n\n"
            md += f"This {term} has built-in support for single sign-on (SSO) authentication using Authelia OIDC.\n"
            md += f"Enable it in your host's configuration under `hmStacks.{item}.oidc.enable = true`.\n"
            md += f"For options and group definitions, refer to the [OIDC template section](../template/README.md#oidc-configuration).\n\n"
            
        readme_path = os.path.join(item_path, "README.md")
        with open(readme_path, "w") as f:
            f.write(md)
            
        print(f"Generated README for {item} at {readme_path}")

if __name__ == "__main__":
    main()
