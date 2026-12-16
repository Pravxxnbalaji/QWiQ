import sys,pathlib
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
import real_auth,password_policy
assert not hasattr(real_auth,'issue') and not hasattr(real_auth,'verify')
assert password_policy.valid_password('Secure#345')
for password in ['123','abcdefghi','Abcdef12','ABCD12!!','aB1! abc','A1!'+('b'*18)]:
    assert not password_policy.valid_password(password)
print('PASS password policy and removal of email-code handlers')
